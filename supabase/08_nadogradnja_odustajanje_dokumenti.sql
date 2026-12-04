-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 8 (v2.11) - ODUSTAJANJE I NOVČANIK DOKUMENATA
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše oglase ni korisnike.
-- Može se pokrenuti i više puta bez štete.
--
--  * posada smije odustati od PRIHVAĆENOG posla najkasnije 48 h prije polaska
--    -> oglas se vraća u Aktivne, poslodavac dobiva obavijest,
--       raniji kandidati dobivaju obavijest da se mjesto ponovno otvorilo
--  * poslodavac vidi koliko je puta kandidat odustao (quit_count)
--  * dokumenti: broj dokumenta, podsjetnici 60 i 30 dana prije isteka i na dan isteka
--  * zdravstveni dokumenti (sanitarna, liječnički) se više ne pohranjuju
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ODUSTAJANJE OD PRIHVAĆENOG POSLA
-- ---------------------------------------------------------------------

-- novi status prijave: "quit" = posada je odustala nakon što je bila prihvaćena
alter table public.applications drop constraint if exists applications_status_check;
alter table public.applications add constraint applications_status_check
    check (status in ('pending', 'accepted', 'rejected', 'withdrawn', 'cancelled', 'closed', 'quit'));

-- brojač odustajanja (vidi ga poslodavac uz kandidata)
alter table public.worker_profiles add column if not exists quit_count int not null default 0;

-- brojač i značku mijenja samo sustav, ne korisnik
create or replace function public.protect_worker_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        new.verified := old.verified;
        new.rating := old.rating;
        new.quit_count := old.quit_count;
    end if;
    new.updated_at := now();
    return new;
end;
$$;

create or replace function public.quit_job(p_application_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_app      public.applications;
    v_job      public.jobs;
    v_owner    uuid;
    v_worker   text;
    v_reopened boolean := false;
    v_waiting  uuid[];
begin
    select * into v_app from public.applications
     where id = p_application_id and worker_id = auth.uid()
       for update;
    if not found or v_app.status <> 'accepted' then
        raise exception 'Ovaj posao nije prihvaćen, pa se od njega ne može odustati.';
    end if;

    -- zaključaj oglas (istovremeno prihvaćanje drugog kandidata)
    select * into v_job from public.jobs where id = v_app.job_id for update;

    if v_job.start_at <= now() + interval '48 hours' then
        raise exception 'Do polaska je manje od 48 sati. Odustajanje više nije moguće u aplikaciji – javite se poslodavcu telefonom.';
    end if;

    update public.applications set status = 'quit', decided_at = now() where id = v_app.id;

    perform set_config('app.trusted', 'on', true);

    update public.worker_profiles set quit_count = quit_count + 1 where user_id = v_app.worker_id;

    -- mjesto se oslobađa; popunjeni oglas se vraća u aktivne, a rok za prijave
    -- (ako je već istekao) produljuje se do polaska
    v_reopened := v_job.status = 'filled';
    update public.jobs
       set filled     = greatest(filled - 1, 0),
           status     = case when status = 'filled' then 'active' else status end,
           closed_at  = case when status = 'filled' then null else closed_at end,
           expires_at = case when status = 'filled' and expires_at <= now() then start_at else expires_at end
     where id = v_job.id;

    perform set_config('app.trusted', 'off', true);

    select c.owner_id into v_owner from public.companies c where c.id = v_job.company_id;
    select full_name into v_worker from public.profiles where id = v_app.worker_id;

    perform public.send_push(
        array[v_owner],
        '⚠️ Kandidat je odustao',
        coalesce(nullif(v_worker, ''), 'Kandidat') || ' je odustao od posla: ' || v_job.title
            || case when v_reopened then '. Oglas je ponovno aktivan.' else '.' end,
        jsonb_build_object('type', 'quit', 'job_id', v_job.id));

    -- kandidati koji su čekali kad se oglas popunio mogu se ponovno prijaviti
    if v_reopened then
        select array_agg(worker_id) into v_waiting
          from public.applications
         where job_id = v_job.id and status = 'closed';
        if v_waiting is not null then
            perform public.send_push(
                v_waiting,
                '🔄 Mjesto se ponovno otvorilo',
                v_job.title || ' – oglas je opet aktivan. Prijavite se ponovno ako ste još slobodni.',
                jsonb_build_object('type', 'reopened', 'job_id', v_job.id));
        end if;
    end if;
end;
$$;

-- ponovna prijava dopuštena i kandidatima čija je prijava bila zatvorena jer se oglas popunio
create or replace function public.apply_to_job(p_job_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
    v_job      public.jobs;
    v_id       uuid;
    v_conflict text;
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role = 'worker') then
        raise exception 'Samo posada se može prijaviti na oglas.';
    end if;

    select * into v_job from public.jobs where id = p_job_id;
    if not found then
        raise exception 'Oglas ne postoji.';
    end if;
    if v_job.status <> 'active' or v_job.expires_at <= now() or v_job.filled >= v_job.spots then
        raise exception 'Ponuda više nije aktivna.';
    end if;

    v_conflict := public.booking_conflict(auth.uid(), v_job.start_at, v_job.end_at, v_job.id);
    if v_conflict is not null then
        raise exception 'Termin je zauzet. Ovaj posao se vremenski preklapa s %. Prijava nije moguća.', v_conflict;
    end if;

    insert into public.applications (job_id, worker_id)
    values (p_job_id, auth.uid())
    on conflict (job_id, worker_id) do update
        set status = 'pending', created_at = now(), decided_at = null
        where public.applications.status in ('withdrawn', 'cancelled', 'closed')
    returning id into v_id;

    if v_id is null then
        raise exception 'Na ovaj oglas se ne možete ponovno prijaviti.';
    end if;
    return v_id;
end;
$$;

-- live feed: provjera preklapanja i za kandidate čija je prijava bila zatvorena
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz
)
language sql stable security definer set search_path = public
as $$
    select j.id, j.company_id, c.name, c.verified, c.rating, c.registry_ok,
           j.category, j.title, j.vessel, j.location_name, j.start_at, j.end_at,
           j.duration, j.licence, j.spots, j.filled, j.pay_amount, j.pay_unit,
           j.tips, j.is_live, j.is_vip, j.expires_at,
           case when p_lat is not null and j.lat is not null
                then public.distance_km(p_lat, p_lng, j.lat, j.lng) end,
           a.status,
           case when j.status = 'active' and (a.status is null or a.status in ('withdrawn', 'cancelled', 'closed'))
                then public.booking_conflict(auth.uid(), j.start_at, j.end_at, j.id) end,
           j.status,
           j.closed_at
      from public.jobs j
      join public.companies c on c.id = j.company_id
      left join public.applications a on a.job_id = j.id and a.worker_id = auth.uid()
     where auth.uid() is not null
       and (
             (j.status = 'active' and j.expires_at > now() and j.filled < j.spots)
          or (j.status = 'filled' and j.closed_at > now() - interval '3 hours' and j.start_at > now())
           )
       and (p_radius_km is null or p_lat is null or j.lat is null
            or public.distance_km(p_lat, p_lng, j.lat, j.lng) <= p_radius_km)
     order by (j.status = 'filled'), j.is_vip desc, j.is_live desc, j.expires_at asc;
$$;


-- ---------------------------------------------------------------------
-- 2. NOVČANIK DOKUMENATA
-- ---------------------------------------------------------------------

alter table public.certificates add column if not exists doc_number text check (doc_number is null or length(doc_number) <= 60);
alter table public.certificates add column if not exists reminded_60_at timestamptz;
alter table public.certificates add column if not exists reminded_30_at timestamptz;
alter table public.certificates add column if not exists reminded_expired_at timestamptz;

-- zdravstveni dokumenti se više ne primaju (posebna pravila za zdravstvene podatke)
create or replace function public.require_health_consent()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if new.type ilike '%sanitar%' or new.type ilike '%liječ%' or new.type ilike '%lijec%' or new.type ilike '%medic%' then
        raise exception 'Zdravstvene dokumente (sanitarna iskaznica, liječnički pregled) aplikacija ne pohranjuje.';
    end if;
    return new;
end;
$$;

-- postojeće sanitarne iskaznice: zapisi se brišu, a popis datoteka se ispiše
-- (datoteke obrišite ručno: Storage > certificates, ako ih ima)
do $$
declare r record;
begin
    for r in select file_path from public.certificates where type ilike '%sanitar%' loop
        raise notice 'Obrišite datoteku u Storage > certificates: %', r.file_path;
    end loop;
    delete from public.certificates where type ilike '%sanitar%';
end $$;

-- dnevni podsjetnici o isteku dokumenata (60 dana, 30 dana, na dan isteka)
create or replace function public.send_document_reminders()
returns void
language plpgsql security definer set search_path = public
as $$
declare
    r    record;
    v_d  int;
begin
    for r in
        select c.id, c.user_id, c.type, c.expires_on,
               c.reminded_60_at, c.reminded_30_at, c.reminded_expired_at
          from public.certificates c
         where c.expires_on is not null
           and c.status <> 'rejected'
           and c.expires_on <= current_date + 60
           and c.expires_on >= current_date - 7      -- stare istekle više ne diramo
    loop
        v_d := r.expires_on - current_date;

        if v_d < 0 and r.reminded_expired_at is null then
            perform public.send_push(array[r.user_id], '⛔ Dokument je istekao',
                r.type || ' više ne vrijedi. Učitajte novi dokument u aplikaciji.',
                jsonb_build_object('type', 'doc_expired', 'certificate_id', r.id));
            update public.certificates set reminded_expired_at = now(), reminded_30_at = coalesce(reminded_30_at, now()),
                   reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 0 and 30 and r.reminded_30_at is null then
            perform public.send_push(array[r.user_id], '⚠️ Dokument uskoro istječe',
                r.type || ' istječe za ' || v_d || ' dana. Na vrijeme ga obnovite.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id));
            update public.certificates set reminded_30_at = now(), reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 31 and 60 and r.reminded_60_at is null then
            perform public.send_push(array[r.user_id], '📅 Podsjetnik: dokument istječe',
                r.type || ' istječe za ' || v_d || ' dana.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id));
            update public.certificates set reminded_60_at = now() where id = r.id;
        end if;
    end loop;

    -- značka VERIFICIRAN se ponovno izračuna za one kojima je dokument upravo istekao
    for r in
        select distinct user_id from public.certificates
         where expires_on between current_date - 2 and current_date - 1
    loop
        perform public.recompute_verified(r.user_id);
    end loop;
end;
$$;

revoke execute on function public.send_document_reminders() from public, anon, authenticated;

-- raspored: svaki dan u 8:00 UTC (9:00 po hrvatskom zimskom vremenu)
create extension if not exists pg_cron;
do $$
begin
    perform cron.unschedule('nautistaff-podsjetnici-dokumenti')
      where exists (select 1 from cron.job where jobname = 'nautistaff-podsjetnici-dokumenti');
    perform cron.schedule('nautistaff-podsjetnici-dokumenti', '0 8 * * *', 'select public.send_document_reminders()');
end $$;


-- ---------------------------------------------------------------------
-- 3. DOZVOLE
-- ---------------------------------------------------------------------
revoke execute on function public.quit_job(uuid) from public, anon;
grant execute on function public.quit_job(uuid) to authenticated;
revoke execute on function public.apply_to_job(uuid) from public, anon;
grant execute on function public.apply_to_job(uuid) to authenticated;
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;

-- provjera: treba ispisati jedan red s rasporedom
select jobname, schedule from cron.job where jobname = 'nautistaff-podsjetnici-dokumenti';
