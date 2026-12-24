-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 18 (v2.43) - ZVONCE (POPIS OBAVIJESTI)
--   1) tablica notifications: svaka push obavijest se i sprema, pa je
--      korisnik vidi pod zvoncem (i na webu). Briše se nakon 60 dana.
--   2) send_push() sprema obavijest pa šalje push (kao do sad)
--   3) mark_notifications_read(): označi pročitano (sve ili odabrane)
--   4) ratings_for() vraća i rater_id / company_id (dodir na sliku -> profil)
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

-- 1) ---------------------------------------------------------------
create table if not exists public.notifications (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references public.profiles(id) on delete cascade,
    title      text not null default '',
    body       text not null default '',
    data       jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    read_at    timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications for select to authenticated
    using (user_id = auth.uid());
grant select on public.notifications to authenticated;
-- upis i brisanje samo preko funkcija (security definer)

-- zvonce se osvježava odmah (real-time)
do $$
begin
    alter publication supabase_realtime add table public.notifications;
exception when others then null;   -- već dodano ili nema publikacije
end $$;

-- 2) ---------------------------------------------------------------
create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}')
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_batch jsonb;
begin
    -- spremi za popis pod zvoncem (i za korisnike bez mobitela / na webu)
    begin
        insert into public.notifications (user_id, title, body, data)
        select distinct u, coalesce(p_title, ''), coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb)
          from unnest(p_users) u
         where u is not null
           and exists (select 1 from public.profiles p where p.id = u);
    exception when others then
        raise warning 'Obavijest nije spremljena: %', sqlerrm;
    end;

    for v_batch in
        select jsonb_agg(jsonb_build_object(
                   'to', t.token, 'title', p_title, 'body', p_body, 'data', p_data,
                   'sound', 'default', 'priority', 'high', 'channelId', 'default'))
          from (select token, (row_number() over (order by token) - 1) / 100 as grp
                  from public.push_tokens
                 where user_id = any(p_users)) t
         group by t.grp
    loop
        perform net.http_post(
            url     := 'https://exp.host/--/api/v2/push/send',
            body    := v_batch,
            headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
        );
    end loop;
exception when others then
    raise warning 'Push obavijest nije poslana: %', sqlerrm;
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;

-- 3) ---------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void
language sql security definer set search_path = public
as $$
    update public.notifications
       set read_at = now()
     where user_id = auth.uid()
       and read_at is null
       and (p_ids is null or id = any(p_ids));
$$;
revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- čišćenje: obavijesti starije od 60 dana (svaki dan u 3:30)
create or replace function public.cleanup_notifications()
returns void
language sql security definer set search_path = public
as $$
    delete from public.notifications where created_at < now() - interval '60 days';
$$;
revoke execute on function public.cleanup_notifications() from public, anon, authenticated;

do $$
begin
    perform cron.unschedule('nautistaff-ciscenje-obavijesti');
exception when others then null;
end $$;
do $$
begin
    perform cron.schedule('nautistaff-ciscenje-obavijesti', '30 2 * * *', 'select public.cleanup_notifications()');
exception when others then
    raise notice 'pg_cron nije dostupan: %', sqlerrm;
end $$;

-- 4) ---------------------------------------------------------------
drop function if exists public.ratings_for(uuid);
create function public.ratings_for(p_user uuid)
returns table (
    id uuid, direction text, stars int, tags text[], comment text, created_at timestamptz,
    job_title text, category text, job_end timestamptz, rater_name text, rater_photo text,
    rater_id uuid, company_id uuid
)
language sql stable security definer set search_path = public
as $$
    select r.id, r.direction, r.stars, r.tags, r.comment, r.created_at,
           j.title, j.category, coalesce(j.end_at, j.start_at),
           case when r.direction = 'company_to_worker' then c.name else coalesce(p.full_name, 'Bivši korisnik') end,
           case when r.direction = 'company_to_worker' then c.logo_path else p.avatar_path end,
           r.rater_id, r.company_id
      from public.ratings r
      left join public.jobs j on j.id = r.job_id
      left join public.companies c on c.id = r.company_id
      left join public.profiles p on p.id = r.rater_id
     where auth.uid() is not null
       and r.ratee_id = p_user
       and r.revealed_at is not null
       and not r.hidden
     order by r.created_at desc
     limit 100;
$$;
revoke execute on function public.ratings_for(uuid) from public, anon;
grant execute on function public.ratings_for(uuid) to authenticated;
