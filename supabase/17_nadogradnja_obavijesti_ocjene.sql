-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 17 (v2.42) - OBAVIJESTI I OCJENE
--   1) obavijest "Ocijenite suradnju" stiže unutar sat vremena od otvaranja
--      ocjenjivanja (prije: jednom dnevno u 9:00 i samo za taj dan).
--      Svaka suradnja dobiva obavijest samo jednom, i to samo strana koja
--      još nije ocijenila.
--   2) my_given_ratings(): ocjene koje sam dao, a još nisu objavljene
--      (za napomenu "Vaša ocjena je spremljena…")
--   3) admin_user_ratings(): administrator vidi sve primljene i dane ocjene
--      korisnika, i one još neobjavljene i sakrivene
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

-- 1) ---------------------------------------------------------------
alter table public.applications add column if not exists rating_notified_at timestamptz;

-- suradnje kojima je ocjenjivanje otvoreno prije više od 7 dana ne dobivaju
-- naknadnu obavijest (da nakon nadogradnje ne stigne hrpa starih obavijesti)
update public.applications a
   set rating_notified_at = now()
  from public.jobs j
 where j.id = a.job_id
   and a.status = 'accepted'
   and a.rating_notified_at is null
   and public.rating_opens_at(j.start_at, j.end_at) <= now() - interval '7 days';

create or replace function public.ratings_daily()
returns void
language plpgsql security definer set search_path = public
as $$
declare
    u   uuid;
    rec record;
begin
    -- ocjene starije od 14 dana postaju vidljive i bez druge strane
    for u in
        with opened as (
            update public.ratings set revealed_at = now()
             where revealed_at is null and created_at < now() - interval '14 days'
            returning ratee_id
        )
        select distinct ratee_id from opened
    loop
        perform public.refresh_ratings(u);
    end loop;

    -- ocjenjivanje se upravo otvorilo -> javi objema stranama (koje još nisu ocijenile)
    for rec in
        select a.id, a.job_id, a.worker_id, c.owner_id, c.name as company_name, p.full_name as worker_name,
               exists (select 1 from public.ratings r where r.application_id = a.id and r.direction = 'worker_to_company') as worker_done,
               exists (select 1 from public.ratings r where r.application_id = a.id and r.direction = 'company_to_worker') as owner_done
          from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.companies c on c.id = j.company_id
          join public.profiles p on p.id = a.worker_id
         where a.status = 'accepted'
           and a.rating_notified_at is null
           and public.rating_opens_at(j.start_at, j.end_at) <= now()
           and public.rating_opens_at(j.start_at, j.end_at) > now() - interval '7 days'
    loop
        if not rec.worker_done then
            perform public.send_push(array[rec.worker_id], 'Ocijenite suradnju',
                'Kako je bilo kod ' || rec.company_name || '? Ocjena pomaže drugoj posadi.',
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id));
        end if;
        if not rec.owner_done then
            perform public.send_push(array[rec.owner_id], 'Ocijenite suradnju',
                'Kako je bilo raditi s ' || coalesce(nullif(rec.worker_name, ''), 'posadom') || '? Ocjena pomaže drugim poslodavcima.',
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id));
        end if;
        update public.applications set rating_notified_at = now() where id = rec.id;
    end loop;
end;
$$;
revoke execute on function public.ratings_daily() from public, anon, authenticated;

-- raspored: svakih sat vremena (u 5. minuti) umjesto jednom dnevno
do $$
begin
    perform cron.unschedule('nautistaff-ocjene');
exception when others then null;
end $$;
do $$
begin
    perform cron.schedule('nautistaff-ocjene', '5 * * * *', 'select public.ratings_daily()');
exception when others then
    raise notice 'pg_cron nije dostupan: %', sqlerrm;
end $$;

-- 2) ---------------------------------------------------------------
create or replace function public.my_given_ratings()
returns table (
    id uuid, application_id uuid, direction text, stars int, created_at timestamptz,
    reveal_at timestamptz, other_name text, other_photo text, job_title text
)
language sql stable security definer set search_path = public
as $$
    select r.id, r.application_id, r.direction, r.stars, r.created_at,
           r.created_at + interval '14 days',
           case when r.direction = 'worker_to_company' then c.name else coalesce(p.full_name, 'Bivši korisnik') end,
           case when r.direction = 'worker_to_company' then c.logo_path else p.avatar_path end,
           j.title
      from public.ratings r
      left join public.jobs j on j.id = r.job_id
      left join public.companies c on c.id = r.company_id
      left join public.profiles p on p.id = r.ratee_id
     where auth.uid() is not null
       and r.rater_id = auth.uid()
       and r.revealed_at is null
     order by r.created_at desc
     limit 50;
$$;
revoke execute on function public.my_given_ratings() from public, anon;
grant execute on function public.my_given_ratings() to authenticated;

-- 3) ---------------------------------------------------------------
create or replace function public.admin_user_ratings(p_user uuid)
returns table (
    id uuid, received boolean, direction text, stars int, tags text[], comment text,
    created_at timestamptz, revealed_at timestamptz, reveal_at timestamptz, hidden boolean,
    other_name text, job_title text
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select r.id, r.ratee_id = p_user, r.direction, r.stars, r.tags, r.comment,
           r.created_at, r.revealed_at, r.created_at + interval '14 days', r.hidden,
           case when r.ratee_id = p_user
                then case when r.direction = 'company_to_worker' then coalesce(c.name, '?') else coalesce(pr.full_name, 'Bivši korisnik') end
                else case when r.direction = 'worker_to_company' then coalesce(c.name, '?') else coalesce(pe.full_name, 'Bivši korisnik') end
           end,
           j.title
      from public.ratings r
      left join public.jobs j on j.id = r.job_id
      left join public.companies c on c.id = r.company_id
      left join public.profiles pr on pr.id = r.rater_id
      left join public.profiles pe on pe.id = r.ratee_id
     where r.ratee_id = p_user or r.rater_id = p_user
     order by r.created_at desc
     limit 200;
end;
$$;
revoke execute on function public.admin_user_ratings(uuid) from public, anon;
grant execute on function public.admin_user_ratings(uuid) to authenticated;
