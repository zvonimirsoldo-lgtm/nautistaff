-- =====================================================================
-- NautiStaff Live: ČIŠĆENJE + POSTAVLJANJE BAZE + POPRAVAK POSTOJEĆIH RAČUNA
-- Može se pokrenuti više puta. Briše testne oglase, prijave, tvrtke i profile
-- (profili se odmah ponovno naprave prazni). Računi (e-mail i lozinka) ostaju.
-- =====================================================================

-- ---------- 0. ČIŠĆENJE prethodnog (djelomičnog) pokretanja ----------
drop trigger if exists on_auth_user_created on auth.users;

drop policy if exists "files_own_rw" on storage.objects;
drop policy if exists "cv_employer_read" on storage.objects;
drop policy if exists "certs_admin_read" on storage.objects;

drop table if exists public.ratings         cascade;
drop table if exists public.feedback        cascade;
drop table if exists public.admin_audit     cascade;
drop table if exists public.company_contacts cascade;
drop table if exists public.vessels         cascade;
drop table if exists public.registry_checks cascade;
drop table if exists public.reports         cascade;
drop table if exists public.worker_unavailability cascade;
drop table if exists public.private_contacts cascade;
drop table if exists public.push_tokens     cascade;
drop table if exists public.applications    cascade;
drop table if exists public.jobs            cascade;
drop table if exists public.certificates    cascade;
drop table if exists public.companies       cascade;
drop table if exists public.worker_profiles cascade;
drop table if exists public.profiles        cascade;

drop function if exists public.handle_new_user()          cascade;
drop function if exists public.is_admin()                 cascade;
drop function if exists public.is_trusted()               cascade;
drop function if exists public.my_company_id()            cascade;
drop function if exists public.distance_km(double precision, double precision, double precision, double precision) cascade;
drop function if exists public.protect_profile_fields()   cascade;
drop function if exists public.protect_worker_fields()    cascade;
drop function if exists public.protect_company_fields()   cascade;
drop function if exists public.protect_job_fields()       cascade;
drop function if exists public.apply_to_job(uuid)         cascade;
drop function if exists public.withdraw_application(uuid) cascade;
drop function if exists public.decide_application(uuid, boolean) cascade;
drop function if exists public.live_feed(double precision, double precision, double precision) cascade;
drop function if exists public.recompute_verified(uuid)   cascade;
drop function if exists public.on_certificate_change()    cascade;
drop function if exists public.get_contact(uuid)          cascade;
drop function if exists public.register_push_token(text, text) cascade;
drop function if exists public.send_push(uuid[], text, text, jsonb) cascade;
drop function if exists public.notify_new_job()           cascade;
drop function if exists public.notify_application()       cascade;
drop function if exists public.booking_conflict(uuid, timestamptz, timestamptz, uuid) cascade;
drop function if exists public.set_job_end()              cascade;
drop function if exists public.job_set_closed_at()        cascade;
drop function if exists public.close_pending_applications() cascade;
drop function if exists public.accept_terms(text)         cascade;
drop function if exists public.set_health_consent(boolean) cascade;
drop function if exists public.require_health_consent()   cascade;
drop function if exists public.export_my_data()           cascade;
drop function if exists public.delete_my_account()        cascade;
drop function if exists public.touch_last_seen(text)      cascade;
drop function if exists public.app_stats()                cascade;

-- =====================================================================
-- NautiStaff Live: baza podataka za Supabase
-- Pokrenuti jednom u Supabase > SQL Editor (cijelu datoteku odjednom).
-- =====================================================================

-- Proširenje za slanje push obavijesti iz baze (HTTP pozivi prema Expo serveru)
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------
-- 1. TABLICE
-- ---------------------------------------------------------------------

-- Osnovni profil svakog korisnika (nastaje automatski pri registraciji)
create table public.profiles (
    id          uuid primary key references auth.users(id) on delete cascade,
    role        text not null default 'worker' check (role in ('worker', 'employer', 'admin')),
    full_name   text not null default '',
    language    text not null default 'hr' check (language in ('hr', 'en')),
    created_at  timestamptz not null default now()
);

-- Detalji za posadu / radnike
create table public.worker_profiles (
    user_id     uuid primary key references public.profiles(id) on delete cascade,
    title       text not null default '',
    categories  text[] not null default '{}',
    experience_years int check (experience_years between 0 and 60),
    languages   text not null default '',
    vessels     text not null default '',
    bio         text not null default '',
    cv_path     text,                               -- putanja u Storage bucketu "cv"
    available   boolean not null default true,
    lat         double precision,                   -- zadnja poznata lokacija (za krug od 30 km)
    lng         double precision,
    rating      numeric(2,1),
    verified    boolean not null default false,     -- mijenja samo admin
    updated_at  timestamptz not null default now()
);

-- Tvrtke / čarter agencije
create table public.companies (
    id          uuid primary key default gen_random_uuid(),
    owner_id    uuid not null unique references public.profiles(id) on delete cascade,
    name        text not null check (length(name) between 2 and 80),
    oib         text check (oib ~ '^[0-9]{11}$'),
    fleet       text not null default '',
    base        text not null default '',
    package     text not null default 'none' check (package in ('none', 'S', 'M', 'VIP')),
    verified    boolean not null default false,     -- mijenja samo admin
    rating      numeric(2,1),
    created_at  timestamptz not null default now()
);

-- Certifikati i licence (voditelj brodice, STCW, sanitarna...)
create table public.certificates (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references public.profiles(id) on delete cascade,
    type        text not null,
    file_path   text not null,                      -- putanja u Storage bucketu "certificates"
    expires_on  date,
    status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at  timestamptz not null default now()
);

-- Oglasi / hitne ponude
create table public.jobs (
    id            uuid primary key default gen_random_uuid(),
    company_id    uuid not null references public.companies(id) on delete cascade,
    category      text not null check (category in ('skipper','hostess','chef','deckhand','cleaner','mechanic','basemanager','wellness')),
    title         text not null check (length(title) between 3 and 80),
    vessel        text not null default '',
    location_name text not null,
    lat           double precision,
    lng           double precision,
    start_at      timestamptz not null,
    end_at        timestamptz not null,     -- kraj posla (za kalendar i provjeru preklapanja)
    duration      text not null default '',
    licence       text not null default '',
    spots         int not null default 1 check (spots between 1 and 50),
    filled        int not null default 0 check (filled >= 0),
    pay_amount    numeric(10,2) not null check (pay_amount > 0),
    pay_unit      text not null default 'day' check (pay_unit in ('day', 'week', 'month')),
    tips          boolean not null default false,
    is_live       boolean not null default true,
    is_vip        boolean not null default false,
    expires_at    timestamptz not null,
    status        text not null default 'active' check (status in ('active', 'filled', 'closed')),
    created_at    timestamptz not null default now(),
    check (filled <= spots),
    constraint jobs_end_after_start check (end_at > start_at and end_at <= start_at + interval '366 days'),
    check (expires_at > created_at)
);

create index jobs_feed_idx on public.jobs (status, expires_at);
create index jobs_company_idx on public.jobs (company_id);

-- Prijave na oglase
create table public.applications (
    id          uuid primary key default gen_random_uuid(),
    job_id      uuid not null references public.jobs(id) on delete cascade,
    worker_id   uuid not null references public.profiles(id) on delete cascade,
    status      text not null default 'pending'
                constraint applications_status_check
                check (status in ('pending', 'accepted', 'rejected', 'withdrawn', 'cancelled')),
                -- cancelled = automatski otkazano jer je radnik prihvaćen na drugom poslu u istom terminu
    created_at  timestamptz not null default now(),
    decided_at  timestamptz,
    unique (job_id, worker_id)
);

create index applications_worker_idx on public.applications (worker_id);

-- Tokeni za push obavijesti (Expo push token po uređaju)
create table public.push_tokens (
    token       text primary key,
    user_id     uuid not null references public.profiles(id) on delete cascade,
    platform    text not null check (platform in ('ios', 'android')),
    updated_at  timestamptz not null default now()
);

-- Privatni kontakt (broj mobitela). Vidi ga samo druga strana NAKON prihvaćanja prijave.
create table public.private_contacts (
    user_id     uuid primary key references public.profiles(id) on delete cascade,
    phone       text not null default '' check (length(phone) <= 30),
    updated_at  timestamptz not null default now()
);

-- Dani koje je radnik u kalendaru označio kao nedostupne (godišnji, privatne obveze...)
create table public.worker_unavailability (
    user_id     uuid not null references public.profiles(id) on delete cascade,
    day         date not null,
    primary key (user_id, day)
);


-- ---------------------------------------------------------------------
-- 2. POMOĆNE FUNKCIJE
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- "Povjerljivi" kontekst: admin, interna funkcija sustava, ili vi u Supabase SQL Editoru.
-- Zahtjevi iz aplikacije uvijek dolaze kao uloga authenticated/anon i nisu povjerljivi.
create or replace function public.is_trusted()
returns boolean
language sql stable set search_path = public
as $$
    select coalesce(
               current_user not in ('authenticated', 'anon')
               or coalesce(current_setting('app.trusted', true), '') = 'on'
               or public.is_admin(),
           false);
$$;

create or replace function public.my_company_id()
returns uuid
language sql stable security definer set search_path = public
as $$
    select id from public.companies where owner_id = auth.uid();
$$;

-- Udaljenost u km između dvije točke (haversine)
create or replace function public.distance_km(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision)
returns double precision
language sql immutable
as $$
    select 6371 * 2 * asin(sqrt(
        power(sin(radians(lat2 - lat1) / 2), 2) +
        cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
    ));
$$;


-- ---------------------------------------------------------------------
-- 3. AUTOMATSKI PROFIL PRI REGISTRACIJI
-- Aplikacija pri registraciji šalje role i full_name u "user metadata".
-- Admin se NE može sam registrirati: ulogu admin dodjeljujete ručno u bazi.
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_role text := coalesce(new.raw_user_meta_data ->> 'role', 'worker');
begin
    if v_role not in ('worker', 'employer') then
        v_role := 'worker';
    end if;

    insert into public.profiles (id, role, full_name)
    values (new.id, v_role, coalesce(new.raw_user_meta_data ->> 'full_name', ''));

    if v_role = 'worker' then
        insert into public.worker_profiles (user_id) values (new.id);
    end if;
    return new;
end;
$$;

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();


-- ---------------------------------------------------------------------
-- 4. ZAŠTITA POLJA KOJA SMIJE MIJENJATI SAMO ADMIN
-- (uloga, verifikacija, ocjena, paket, popunjenost oglasa)
-- ---------------------------------------------------------------------

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() and new.role <> old.role then
        raise exception 'Uloga se ne može mijenjati.';
    end if;
    return new;
end;
$$;

create trigger protect_profiles before update on public.profiles
    for each row execute function public.protect_profile_fields();

create or replace function public.protect_worker_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    -- plavu značku postavlja samo sustav (nakon što admin odobri licencu) ili admin
    if not public.is_trusted() then
        new.verified := old.verified;
        new.rating := old.rating;
    end if;
    new.updated_at := now();
    return new;
end;
$$;

create trigger protect_worker_profiles before update on public.worker_profiles
    for each row execute function public.protect_worker_fields();

create or replace function public.protect_company_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if tg_op = 'INSERT' then
            new.verified := false;
            new.rating := null;
            new.package := 'none';
        else
            new.verified := old.verified;
            new.rating := old.rating;
            new.package := old.package;
            new.owner_id := old.owner_id;
        end if;
    end if;
    return new;
end;
$$;

create trigger protect_companies before insert or update on public.companies
    for each row execute function public.protect_company_fields();

-- Poslodavac ne smije ručno mijenjati popunjenost, VIP oznaku ni rok nakon objave.
-- (filled mijenja samo funkcija decide_application, koja postavlja app.trusted)
create or replace function public.protect_job_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if public.is_trusted() then
        return new;
    end if;
    if tg_op = 'INSERT' then
        new.filled := 0;
        new.status := 'active';
        new.is_vip := false;          -- VIP dodjeljuje sustav nakon plaćanja
        if new.expires_at > now() + interval '30 days' then
            raise exception 'Rok oglasa može biti najviše 30 dana.';
        end if;
    else
        new.filled := old.filled;
        new.is_vip := old.is_vip;
        new.company_id := old.company_id;
        new.expires_at := old.expires_at;
        -- poslodavac smije samo zatvoriti oglas, ne i ponovno otvoriti
        if new.status <> old.status and new.status <> 'closed' then
            new.status := old.status;
        end if;
    end if;
    return new;
end;
$$;

create trigger protect_jobs before insert or update on public.jobs
    for each row execute function public.protect_job_fields();


-- ---------------------------------------------------------------------
-- 5. RADNJE (pozivaju se iz aplikacije kao RPC)
-- Sve provjere roka i broja mjesta rade se na serveru, ne na mobitelu.
-- ---------------------------------------------------------------------

-- Kraj posla: ako ga aplikacija ne pošalje, izračuna se iz trajanja ("7 dana" -> +7 dana)
create or replace function public.set_job_end()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if new.end_at is null then
        new.end_at := new.start_at + make_interval(days => greatest(1, least(365,
            coalesce(nullif(substring(new.duration from '\d+'), '')::int, 1))));
    end if;
    return new;
end;
$$;

drop trigger if exists jobs_set_end on public.jobs;
create trigger jobs_set_end before insert on public.jobs
    for each row execute function public.set_job_end();

-- Je li radnik zauzet u zadanom terminu? Vraća opis preklapanja ili NULL ako je slobodan.
-- Zauzet = već PRIHVAĆEN na drugom poslu u tom terminu, ili je taj dan sam označio kao nedostupan.
create or replace function public.booking_conflict(p_worker uuid, p_start timestamptz, p_end timestamptz,
                                                   p_exclude_job uuid default null)
returns text
language sql stable security definer set search_path = public
as $$
    select coalesce(
        (select 'poslom „' || j.title || '" (' || c.name || ', '
                || to_char(j.start_at at time zone 'Europe/Zagreb', 'FMDD.FMMM.') || ' – '
                || to_char(j.end_at at time zone 'Europe/Zagreb', 'FMDD.FMMM.') || ')'
           from public.applications a
           join public.jobs j on j.id = a.job_id
           join public.companies c on c.id = j.company_id
          where a.worker_id = p_worker
            and a.status = 'accepted'
            and (p_exclude_job is null or j.id <> p_exclude_job)
            and j.start_at < p_end and p_start < j.end_at
          order by j.start_at
          limit 1),
        (select 'danom koji ste u kalendaru označili kao nedostupan (' || to_char(u.day, 'FMDD.FMMM.') || ')'
           from public.worker_unavailability u
          where u.user_id = p_worker
            and (u.day::timestamp at time zone 'Europe/Zagreb') < p_end
            and p_start < ((u.day + 1)::timestamp at time zone 'Europe/Zagreb')
          order by u.day
          limit 1));
$$;

-- Instant prijava radnika na oglas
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

    -- ZAUZET TERMIN: ne može se prijaviti na posao koji se preklapa s već rezerviranim
    v_conflict := public.booking_conflict(auth.uid(), v_job.start_at, v_job.end_at, v_job.id);
    if v_conflict is not null then
        raise exception 'Termin je zauzet. Ovaj posao se vremenski preklapa s %. Prijava nije moguća.', v_conflict;
    end if;

    insert into public.applications (job_id, worker_id)
    values (p_job_id, auth.uid())
    on conflict (job_id, worker_id) do update
        set status = 'pending', created_at = now(), decided_at = null
        where public.applications.status in ('withdrawn', 'cancelled')
    returning id into v_id;

    if v_id is null then
        raise exception 'Već ste se prijavili na ovaj oglas.';
    end if;
    return v_id;
end;
$$;

-- Poslodavac prihvaća ili odbija kandidata
create or replace function public.decide_application(p_application_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_app public.applications;
    v_job public.jobs;
begin
    select * into v_app from public.applications where id = p_application_id;
    if not found or v_app.status <> 'pending' then
        raise exception 'Prijava nije na čekanju.';
    end if;

    -- zaključaj oglas da dva istovremena prihvaćanja ne prepune mjesta
    select * into v_job from public.jobs where id = v_app.job_id for update;
    if v_job.company_id is distinct from public.my_company_id() then
        raise exception 'Ovo nije vaš oglas.';
    end if;

    if p_accept then
        if v_job.status <> 'active' or v_job.expires_at <= now() or v_job.filled >= v_job.spots then
            raise exception 'Oglas više nije aktivan ili je popunjen.';
        end if;
        -- kandidat je u međuvremenu možda prihvaćen na drugom poslu u istom terminu
        if public.booking_conflict(v_app.worker_id, v_job.start_at, v_job.end_at, v_job.id) is not null then
            raise exception 'Kandidat je u tom terminu već angažiran na drugom poslu ili nije dostupan. Odaberite drugog kandidata.';
        end if;

        update public.applications set status = 'accepted', decided_at = now() where id = v_app.id;

        perform set_config('app.trusted', 'on', true);
        update public.jobs
           set filled = filled + 1,
               status = case when filled + 1 >= spots then 'filled' else status end
         where id = v_job.id;
        perform set_config('app.trusted', 'off', true);

        -- ostale prijave tog radnika koje se vremenski preklapaju automatski se otkazuju
        update public.applications a
           set status = 'cancelled', decided_at = now()
          from public.jobs j
         where a.job_id = j.id
           and a.worker_id = v_app.worker_id
           and a.status = 'pending'
           and a.id <> v_app.id
           and j.start_at < v_job.end_at and v_job.start_at < j.end_at;
    else
        update public.applications set status = 'rejected', decided_at = now() where id = v_app.id;
    end if;
end;
$$;

-- Live feed za radnika: aktivni oglasi, po želji samo u krugu X km.
-- "conflict" opisuje preklapanje s već rezerviranim terminom (tada se prijava ne nudi).
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text
)
language sql stable security definer set search_path = public
as $$
    select j.id, j.company_id, c.name, c.verified, c.rating,
           j.category, j.title, j.vessel, j.location_name, j.start_at, j.end_at,
           j.duration, j.licence, j.spots, j.filled, j.pay_amount, j.pay_unit,
           j.tips, j.is_live, j.is_vip, j.expires_at,
           case when p_lat is not null and j.lat is not null
                then public.distance_km(p_lat, p_lng, j.lat, j.lng) end,
           a.status,
           case when a.status is null or a.status in ('withdrawn', 'cancelled')
                then public.booking_conflict(auth.uid(), j.start_at, j.end_at, j.id) end
      from public.jobs j
      join public.companies c on c.id = j.company_id
      left join public.applications a on a.job_id = j.id and a.worker_id = auth.uid()
     where auth.uid() is not null
       and j.status = 'active'
       and j.expires_at > now()
       and j.filled < j.spots
       and (p_radius_km is null or p_lat is null or j.lat is null
            or public.distance_km(p_lat, p_lng, j.lat, j.lng) <= p_radius_km)
     order by j.is_vip desc, j.is_live desc, j.expires_at asc;
$$;

-- Radnik povlači prijavu
create or replace function public.withdraw_application(p_application_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    update public.applications
       set status = 'withdrawn', decided_at = now()
     where id = p_application_id
       and worker_id = auth.uid()
       and status = 'pending';
    if not found then
        raise exception 'Prijava se ne može povući.';
    end if;
end;
$$;



-- ---------------------------------------------------------------------
-- 5b. VERIFICIRANI PROFIL (plava značka)
-- Radnik učita licencu -> status "na provjeri" -> admin odobri -> značka se
-- uključi automatski. Ako se licenca odbije ili obriše, značka se ugasi.
-- ---------------------------------------------------------------------

create or replace function public.recompute_verified(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    perform set_config('app.trusted', 'on', true);
    update public.worker_profiles
       set verified = exists (
               select 1 from public.certificates c
                where c.user_id = p_user
                  and c.status = 'approved'
                  and (c.expires_on is null or c.expires_on >= current_date))
     where user_id = p_user;
    perform set_config('app.trusted', 'off', true);
end;
$$;

create or replace function public.on_certificate_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    perform public.recompute_verified(coalesce(new.user_id, old.user_id));
    return null;
end;
$$;

create trigger certificates_changed
    after insert or update or delete on public.certificates
    for each row execute function public.on_certificate_change();


-- ---------------------------------------------------------------------
-- 5c. KONTAKT NAKON PRIHVAĆANJA
-- Radnik dobiva kontakt poslodavca, poslodavac kontakt radnika,
-- ali tek kad je prijava prihvaćena, i samo te dvije strane.
-- ---------------------------------------------------------------------

create or replace function public.get_contact(p_application_id uuid)
returns table (name text, company text, phone text, email text)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
    v_app     public.applications;
    v_owner   uuid;
    v_company text;
    v_other   uuid;
begin
    select * into v_app from public.applications where id = p_application_id;
    if not found or v_app.status <> 'accepted' then
        raise exception 'Kontakt je dostupan tek nakon prihvaćanja prijave.';
    end if;

    select c.owner_id, c.name into v_owner, v_company
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = v_app.job_id;

    if auth.uid() = v_app.worker_id then
        v_other := v_owner;
    elsif auth.uid() = v_owner then
        v_other := v_app.worker_id;
    else
        raise exception 'Nemate pristup ovom kontaktu.';
    end if;

    return query
        select p.full_name, v_company, coalesce(pc.phone, ''), u.email::text
          from public.profiles p
          join auth.users u on u.id = p.id
          left join public.private_contacts pc on pc.user_id = p.id
         where p.id = v_other;
end;
$$;


-- ---------------------------------------------------------------------
-- 5d. PUSH OBAVIJESTI
-- Baza sama šalje obavijesti preko Expo push servisa:
--   * nova ponuda      -> posadi u krugu 30 km koja radi to zanimanje
--   * nova prijava     -> poslodavcu
--   * prihvaćen/odbijen -> radniku
-- Greška u slanju nikad ne blokira objavu ili prijavu.
-- ---------------------------------------------------------------------

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then
        raise exception 'Niste prijavljeni.';
    end if;
    insert into public.push_tokens (token, user_id, platform, updated_at)
    values (p_token, auth.uid(), p_platform, now())
    on conflict (token) do update
        set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}')
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_batch jsonb;
begin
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

create or replace function public.notify_new_job()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_users   uuid[];
    v_company text;
begin
    select name into v_company from public.companies where id = new.company_id;

    select array_agg(w.user_id) into v_users
      from public.worker_profiles w
      join public.profiles p on p.id = w.user_id
     where p.role = 'worker'
       and w.available
       and (cardinality(w.categories) = 0 or new.category = any(w.categories))
       and (w.lat is null or new.lat is null
            or public.distance_km(w.lat, w.lng, new.lat, new.lng) <= 30)
       -- ne šaljemo obavijest onima koji su u tom terminu već zauzeti
       and public.booking_conflict(w.user_id, new.start_at, new.end_at, new.id) is null;

    if v_users is not null then
        perform public.send_push(
            v_users,
            case when new.is_live then '⚡ Hitna ponuda: ' else 'Nova ponuda: ' end || new.title,
            new.location_name || ' · ' || round(new.pay_amount)::text || ' € · ' || coalesce(v_company, ''),
            jsonb_build_object('type', 'job', 'job_id', new.id));
    end if;
    return null;
end;
$$;

create trigger jobs_notify
    after insert on public.jobs
    for each row execute function public.notify_new_job();

create or replace function public.notify_application()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_title   text;
    v_owner   uuid;
    v_company text;
    v_worker  text;
begin
    select j.title, c.owner_id, c.name into v_title, v_owner, v_company
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = new.job_id;

    if tg_op = 'INSERT' or (new.status = 'pending' and old.status <> 'pending') then
        select full_name into v_worker from public.profiles where id = new.worker_id;
        perform public.send_push(
            array[v_owner], '🔔 Novi kandidat: ' || coalesce(nullif(v_worker, ''), 'kandidat'),
            'Prijava za: ' || v_title || '. Otvorite aplikaciju i odgovorite.',
            jsonb_build_object('type', 'application', 'job_id', new.job_id));
    elsif new.status = 'accepted' and old.status <> 'accepted' then
        perform public.send_push(
            array[new.worker_id], '🎉 Prihvaćeni ste!',
            v_company || ' vas je odabrao za: ' || v_title || '. Otvorite aplikaciju za kontakt.',
            jsonb_build_object('type', 'accepted', 'job_id', new.job_id));
    elsif new.status = 'rejected' and old.status <> 'rejected' then
        perform public.send_push(
            array[new.worker_id], 'Odgovor na prijavu',
            v_company || ' je odabrao drugog kandidata za: ' || v_title,
            jsonb_build_object('type', 'rejected', 'job_id', new.job_id));
    end if;
    return null;
end;
$$;

create trigger applications_notify
    after insert or update on public.applications
    for each row execute function public.notify_application();


-- ---------------------------------------------------------------------
-- 6. SIGURNOSNA PRAVILA (Row Level Security)
-- Bez ovoga bi svatko s ključem aplikacije mogao čitati i mijenjati sve.
-- ---------------------------------------------------------------------

alter table public.profiles        enable row level security;
alter table public.worker_profiles enable row level security;
alter table public.companies       enable row level security;
alter table public.certificates    enable row level security;
alter table public.jobs            enable row level security;
alter table public.applications    enable row level security;
alter table public.push_tokens     enable row level security;
alter table public.private_contacts enable row level security;
alter table public.worker_unavailability enable row level security;

-- profiles: prijavljeni korisnici vide imena; svatko mijenja samo svoj
create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_update_own" on public.profiles for update to authenticated
    using (id = auth.uid()) with check (id = auth.uid());

-- worker_profiles: vidljivi prijavljenima (to je "burza" posade); mijenja vlasnik
create policy "worker_select" on public.worker_profiles for select to authenticated using (true);
create policy "worker_update_own" on public.worker_profiles for update to authenticated
    using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

-- companies: vidljive svima prijavljenima; poslodavac kreira i mijenja svoju
create policy "companies_select" on public.companies for select to authenticated using (true);
create policy "companies_insert_own" on public.companies for insert to authenticated
    with check (owner_id = auth.uid()
                and exists (select 1 from public.profiles where id = auth.uid() and role = 'employer'));
create policy "companies_update_own" on public.companies for update to authenticated
    using (owner_id = auth.uid() or public.is_admin());

-- certificates: vidi vlasnik i admin; vlasnik dodaje; admin odobrava
create policy "certs_select" on public.certificates for select to authenticated
    using (user_id = auth.uid() or public.is_admin());
create policy "certs_insert_own" on public.certificates for insert to authenticated
    with check (user_id = auth.uid() and status = 'pending');
create policy "certs_admin_update" on public.certificates for update to authenticated
    using (public.is_admin());
create policy "certs_delete_own" on public.certificates for delete to authenticated
    using (user_id = auth.uid());

-- jobs: prijavljeni vide oglase; poslodavac objavljuje i mijenja samo svoje
create policy "jobs_select" on public.jobs for select to authenticated using (true);
create policy "jobs_insert_own" on public.jobs for insert to authenticated
    with check (company_id = public.my_company_id());
create policy "jobs_update_own" on public.jobs for update to authenticated
    using (company_id = public.my_company_id() or public.is_admin())
    with check (company_id = public.my_company_id() or public.is_admin());

-- applications: radnik vidi svoje; poslodavac vidi prijave na svoje oglase.
-- Upis i promjene idu ISKLJUČIVO preko funkcija iz odjeljka 5.
create policy "apps_select" on public.applications for select to authenticated
    using (
        worker_id = auth.uid()
        or exists (select 1 from public.jobs j where j.id = job_id and j.company_id = public.my_company_id())
        or public.is_admin()
    );

-- push_tokens: svatko upravlja samo svojim tokenima
create policy "push_own" on public.push_tokens for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

-- private_contacts: svatko vidi i mijenja SAMO svoj broj (drugi ga dobivaju preko get_contact)
create policy "contact_own" on public.private_contacts for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

-- worker_unavailability: radnik upravlja samo svojim kalendarom
create policy "unavail_own" on public.worker_unavailability for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 7. DOZVOLE ZA RPC FUNKCIJE
-- ---------------------------------------------------------------------

-- Novi Supabase projekti više ne daju automatski pristup tablicama,
-- pa ga dajemo izričito. Što tko smije vidjeti i dalje određuju pravila iz odjeljka 6.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

revoke execute on function public.apply_to_job(uuid) from public, anon;
revoke execute on function public.withdraw_application(uuid) from public, anon;
revoke execute on function public.decide_application(uuid, boolean) from public, anon;
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.apply_to_job(uuid) to authenticated;
grant execute on function public.withdraw_application(uuid) to authenticated;
grant execute on function public.decide_application(uuid, boolean) to authenticated;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;

revoke execute on function public.get_contact(uuid) from public, anon;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.get_contact(uuid) to authenticated;
grant execute on function public.register_push_token(text, text) to authenticated;

-- interne funkcije: ne smiju se pozivati iz aplikacije
revoke execute on function public.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.recompute_verified(uuid) from public, anon, authenticated;
revoke execute on function public.booking_conflict(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 8. REAL-TIME: promjene na oglasima i prijavama šalju se odmah u aplikaciju
-- ---------------------------------------------------------------------

alter publication supabase_realtime add table public.jobs;
alter publication supabase_realtime add table public.applications;


-- ---------------------------------------------------------------------
-- 9. POHRANA DATOTEKA (CV i certifikati), privatni bucketi
-- Svaki korisnik sprema u mapu nazvanu po svom ID-u: <user_id>/datoteka.pdf
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('cv', 'cv', false), ('certificates', 'certificates', false)
on conflict (id) do nothing;

create policy "files_own_rw" on storage.objects for all to authenticated
    using (bucket_id in ('cv', 'certificates') and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id in ('cv', 'certificates') and (storage.foldername(name))[1] = auth.uid()::text);

-- Poslodavac smije vidjeti CV kandidata koji se prijavio na njegov oglas; admin vidi sve
create policy "cv_employer_read" on storage.objects for select to authenticated
    using (
        bucket_id = 'cv' and (
            public.is_admin()
            or exists (
                select 1 from public.applications a
                  join public.jobs j on j.id = a.job_id
                 where a.worker_id::text = (storage.foldername(name))[1]
                   and j.company_id = public.my_company_id()
            )
        )
    );

create policy "certs_admin_read" on storage.objects for select to authenticated
    using (bucket_id = 'certificates' and public.is_admin());
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 4 - ŽIVOTNI CIKLUS OGLASA
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše postojeće podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * oglas pamti kad je popunjen/zatvoren (closed_at)
--  * poslodavac oglas može ručno označiti kao popunjen ili ga otkazati
--  * kad se oglas popuni ili zatvori, kandidati na čekanju dobivaju status
--    "closed" i push obavijest (ne čekaju uzalud)
--  * rok za prijave ne može biti nakon polaska
--  * kandidata se može prihvatiti i nakon isteka roka za prijave, sve do polaska
--  * popunjeni oglasi ostaju u ponudama još 3 sata, prigušeni i na dnu
-- =====================================================================

-- 1. Kad je oglas popunjen/zatvoren
alter table public.jobs add column if not exists closed_at timestamptz;
update public.jobs set closed_at = created_at where status in ('filled', 'closed') and closed_at is null;

-- 2. Novi status prijave: "closed" (oglas popunjen/zatvoren prije odluke o ovoj prijavi)
alter table public.applications drop constraint if exists applications_status_check;
alter table public.applications add constraint applications_status_check
    check (status in ('pending', 'accepted', 'rejected', 'withdrawn', 'cancelled', 'closed'));

-- 3. Što poslodavac smije mijenjati na oglasu
create or replace function public.protect_job_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if public.is_trusted() then
        return new;
    end if;
    if tg_op = 'INSERT' then
        new.filled := 0;
        new.status := 'active';
        new.is_vip := false;          -- VIP dodjeljuje sustav nakon plaćanja
        new.closed_at := null;
        if new.expires_at > now() + interval '30 days' then
            raise exception 'Rok oglasa može biti najviše 30 dana.';
        end if;
        -- rok za prijave najkasnije u trenutku polaska
        if new.expires_at > new.start_at then
            new.expires_at := new.start_at;
        end if;
    else
        new.filled := old.filled;
        new.is_vip := old.is_vip;
        new.company_id := old.company_id;
        new.expires_at := old.expires_at;
        new.closed_at := old.closed_at;
        -- aktivan oglas poslodavac smije označiti kao popunjen ili ga otkazati, ali ne i ponovno otvoriti
        if new.status <> old.status and (old.status <> 'active' or new.status not in ('filled', 'closed')) then
            new.status := old.status;
        end if;
    end if;
    return new;
end;
$$;

-- 4. Zapamti trenutak popunjavanja/zatvaranja (okida se zadnji, nakon zaštite)
create or replace function public.job_set_closed_at()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if new.status <> old.status and new.status in ('filled', 'closed') then
        new.closed_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists zz_jobs_set_closed_at on public.jobs;
create trigger zz_jobs_set_closed_at before update on public.jobs
    for each row execute function public.job_set_closed_at();

-- 5. Kad se oglas popuni ili zatvori, svim kandidatima na čekanju javi da je gotovo
create or replace function public.close_pending_applications()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if new.status <> old.status and new.status in ('filled', 'closed') then
        update public.applications
           set status = 'closed', decided_at = now()
         where job_id = new.id and status = 'pending';
    end if;
    return null;
end;
$$;

drop trigger if exists jobs_close_pending on public.jobs;
create trigger jobs_close_pending after update on public.jobs
    for each row execute function public.close_pending_applications();

-- 6. Prihvaćanje kandidata (sada moguće do polaska)
-- Poslodavac prihvaća ili odbija kandidata
create or replace function public.decide_application(p_application_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_app public.applications;
    v_job public.jobs;
begin
    select * into v_app from public.applications where id = p_application_id;
    if not found or v_app.status <> 'pending' then
        raise exception 'Prijava nije na čekanju.';
    end if;

    -- zaključaj oglas da dva istovremena prihvaćanja ne prepune mjesta
    select * into v_job from public.jobs where id = v_app.job_id for update;
    if v_job.company_id is distinct from public.my_company_id() then
        raise exception 'Ovo nije vaš oglas.';
    end if;

    if p_accept then
        -- rok za PRIJAVE može isteći, ali kandidata se može prihvatiti sve do polaska
        if v_job.status <> 'active' or v_job.start_at <= now() or v_job.filled >= v_job.spots then
            raise exception 'Oglas više nije aktivan: popunjen je, zatvoren ili je polazak već prošao.';
        end if;
        -- kandidat je u međuvremenu možda prihvaćen na drugom poslu u istom terminu
        if public.booking_conflict(v_app.worker_id, v_job.start_at, v_job.end_at, v_job.id) is not null then
            raise exception 'Kandidat je u tom terminu već angažiran na drugom poslu ili nije dostupan. Odaberite drugog kandidata.';
        end if;

        update public.applications set status = 'accepted', decided_at = now() where id = v_app.id;

        perform set_config('app.trusted', 'on', true);
        update public.jobs
           set filled = filled + 1,
               status = case when filled + 1 >= spots then 'filled' else status end
         where id = v_job.id;
        perform set_config('app.trusted', 'off', true);

        -- ostale prijave tog radnika koje se vremenski preklapaju automatski se otkazuju
        update public.applications a
           set status = 'cancelled', decided_at = now()
          from public.jobs j
         where a.job_id = j.id
           and a.worker_id = v_app.worker_id
           and a.status = 'pending'
           and a.id <> v_app.id
           and j.start_at < v_job.end_at and v_job.start_at < j.end_at;
    else
        update public.applications set status = 'rejected', decided_at = now() where id = v_app.id;
    end if;
end;
$$;


-- 7. Live feed: aktivni oglasi + oglasi popunjeni u zadnja 3 sata (prigušeni, na dnu)
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz
)
language sql stable security definer set search_path = public
as $$
    select j.id, j.company_id, c.name, c.verified, c.rating,
           j.category, j.title, j.vessel, j.location_name, j.start_at, j.end_at,
           j.duration, j.licence, j.spots, j.filled, j.pay_amount, j.pay_unit,
           j.tips, j.is_live, j.is_vip, j.expires_at,
           case when p_lat is not null and j.lat is not null
                then public.distance_km(p_lat, p_lng, j.lat, j.lng) end,
           a.status,
           case when j.status = 'active' and (a.status is null or a.status in ('withdrawn', 'cancelled'))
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

-- 8. Obavijest kandidatu kad je oglas zatvoren prije odluke
create or replace function public.notify_application()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_title   text;
    v_owner   uuid;
    v_company text;
    v_worker  text;
begin
    select j.title, c.owner_id, c.name into v_title, v_owner, v_company
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = new.job_id;

    if tg_op = 'INSERT' or (new.status = 'pending' and old.status <> 'pending') then
        select full_name into v_worker from public.profiles where id = new.worker_id;
        perform public.send_push(
            array[v_owner], '🔔 Novi kandidat: ' || coalesce(nullif(v_worker, ''), 'kandidat'),
            'Prijava za: ' || v_title || '. Otvorite aplikaciju i odgovorite.',
            jsonb_build_object('type', 'application', 'job_id', new.job_id));
    elsif new.status = 'accepted' and old.status <> 'accepted' then
        perform public.send_push(
            array[new.worker_id], '🎉 Prihvaćeni ste!',
            v_company || ' vas je odabrao za: ' || v_title || '. Otvorite aplikaciju za kontakt.',
            jsonb_build_object('type', 'accepted', 'job_id', new.job_id));
    elsif new.status = 'rejected' and old.status <> 'rejected' then
        perform public.send_push(
            array[new.worker_id], 'Odgovor na prijavu',
            v_company || ' je odabrao drugog kandidata za: ' || v_title,
            jsonb_build_object('type', 'rejected', 'job_id', new.job_id));
    elsif new.status = 'closed' and old.status <> 'closed' then
        perform public.send_push(
            array[new.worker_id], 'Oglas je popunjen',
            v_title || ' (' || v_company || ') više nije dostupan. Hvala na prijavi, nove ponude stižu uskoro!',
            jsonb_build_object('type', 'closed', 'job_id', new.job_id));
    end if;
    return null;
end;
$$;

-- 9. Dozvole
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;
revoke execute on function public.decide_application(uuid, boolean) from public, anon;
grant execute on function public.decide_application(uuid, boolean) to authenticated;
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 5 - PRIVATNOST I PRAVNI DIO (GDPR, DSA)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše postojeće podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * bilježi se tko je i kada prihvatio koju verziju Uvjeta i Politike privatnosti
--  * izričita privola za zdravstvene dokumente (sanitarna iskaznica)
--  * radnik može isključiti korištenje lokacije
--  * prijava sumnjivih oglasa i korisnika (pregledava administrator)
--  * korisnik može preuzeti sve svoje podatke i obrisati račun
-- =====================================================================

-- 1. Prihvaćanje uvjeta i privola
alter table public.profiles add column if not exists terms_version text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists health_consent_at timestamptz;

-- korisnik ta polja ne mijenja izravno, nego preko funkcija ispod
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if new.role <> old.role then
            raise exception 'Uloga se ne može mijenjati.';
        end if;
        new.terms_version := old.terms_version;
        new.terms_accepted_at := old.terms_accepted_at;
        new.health_consent_at := old.health_consent_at;
    end if;
    return new;
end;
$$;

create or replace function public.accept_terms(p_version text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    update public.profiles
       set terms_version = p_version, terms_accepted_at = now()
     where id = auth.uid();
end;
$$;

-- p_consent = true daje privolu, false je povlači
create or replace function public.set_health_consent(p_consent boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    update public.profiles
       set health_consent_at = case when p_consent then now() else null end
     where id = auth.uid();
end;
$$;

-- Sanitarnu iskaznicu (zdravstveni podatak) nije moguće učitati bez izričite privole
create or replace function public.require_health_consent()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if new.type ilike '%sanitarn%'
       and not exists (select 1 from public.profiles where id = new.user_id and health_consent_at is not null) then
        raise exception 'Za učitavanje sanitarne iskaznice potrebna je vaša izričita privola za obradu zdravstvenih podataka.';
    end if;
    return new;
end;
$$;

drop trigger if exists certificates_health_consent on public.certificates;
create trigger certificates_health_consent before insert on public.certificates
    for each row execute function public.require_health_consent();


-- 2. Radnik može isključiti korištenje lokacije
alter table public.worker_profiles add column if not exists share_location boolean not null default true;


-- 3. Prijave sumnjivih oglasa i korisnika (EU Akt o digitalnim uslugama)
create table if not exists public.reports (
    id               uuid primary key default gen_random_uuid(),
    reporter_id      uuid references public.profiles(id) on delete set null,
    job_id           uuid references public.jobs(id) on delete set null,
    reported_user_id uuid references public.profiles(id) on delete set null,
    reason           text not null check (length(reason) between 2 and 80),
    details          text not null default '' check (length(details) <= 1000),
    status           text not null default 'open' check (status in ('open', 'resolved')),
    created_at       timestamptz not null default now()
);
-- prijava ostaje sačuvana i kad se prijavljeni oglas ili korisnik obriše
alter table public.reports drop constraint if exists reports_check;
alter table public.reports enable row level security;
drop policy if exists "reports_insert_own" on public.reports;
drop policy if exists "reports_select" on public.reports;
drop policy if exists "reports_admin_update" on public.reports;
create policy "reports_insert_own" on public.reports for insert to authenticated
    with check (reporter_id = auth.uid() and status = 'open'
                and (job_id is not null or reported_user_id is not null));
create policy "reports_select" on public.reports for select to authenticated
    using (reporter_id = auth.uid() or public.is_admin());
create policy "reports_admin_update" on public.reports for update to authenticated
    using (public.is_admin());
grant select, insert, update on public.reports to authenticated;


-- 4. Preuzimanje svih vlastitih podataka (GDPR pravo na pristup i prenosivost)
create or replace function public.export_my_data()
returns jsonb
language sql stable security definer set search_path = public
as $$
    select jsonb_build_object(
        'izvezeno', now(),
        'racun', (select jsonb_build_object('email', u.email, 'registriran', u.created_at) from auth.users u where u.id = auth.uid()),
        'profil', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
        'profil_posade', (select to_jsonb(w) from public.worker_profiles w where w.user_id = auth.uid()),
        'kontakt', (select to_jsonb(c) from public.private_contacts c where c.user_id = auth.uid()),
        'tvrtka', (select to_jsonb(c) from public.companies c where c.owner_id = auth.uid()),
        'licence', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.certificates c where c.user_id = auth.uid()),
        'prijave_na_oglase', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'oglas', j.title, 'pocetak', j.start_at, 'kraj', j.end_at,
                                  'status', a.status, 'prijavljeno', a.created_at)), '[]')
                                from public.applications a join public.jobs j on j.id = a.job_id
                               where a.worker_id = auth.uid()),
        'moji_oglasi', (select coalesce(jsonb_agg(to_jsonb(j)), '[]')
                          from public.jobs j join public.companies c on c.id = j.company_id
                         where c.owner_id = auth.uid()),
        'nedostupni_dani', (select coalesce(jsonb_agg(u.day order by u.day), '[]') from public.worker_unavailability u where u.user_id = auth.uid()),
        'moje_prijave_sadrzaja', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.reports r where r.reporter_id = auth.uid())
    );
$$;


-- 5. Brisanje računa (GDPR pravo na brisanje; Google Play to traži)
-- Datoteke (CV, licence) aplikacija briše prije poziva ove funkcije.
-- Brisanjem korisnika automatski se brišu profil, kontakt, licence, prijave,
-- kalendar, tvrtka i njezini oglasi.
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    if public.is_admin() and (select count(*) from public.profiles where role = 'admin') = 1 then
        raise exception 'Ovo je jedini administratorski račun i ne može se obrisati iz aplikacije.';
    end if;
    delete from auth.users where id = auth.uid();
end;
$$;


-- 6. Dozvole
revoke execute on function public.accept_terms(text) from public, anon;
revoke execute on function public.set_health_consent(boolean) from public, anon;
revoke execute on function public.export_my_data() from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.accept_terms(text) to authenticated;
grant execute on function public.set_health_consent(boolean) to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 6 - OGLASI DO 6 MJESECI UNAPRIJED
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Rok za prijave sada može biti do 6 mjeseci ("Do polaska"); prije je bio najviše 30 dana.
-- =====================================================================

create or replace function public.protect_job_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if public.is_trusted() then
        return new;
    end if;
    if tg_op = 'INSERT' then
        new.filled := 0;
        new.status := 'active';
        new.is_vip := false;          -- VIP dodjeljuje sustav nakon plaćanja
        new.closed_at := null;
        -- oglasi do 6 mjeseci unaprijed: rok za prijave može trajati do polaska
        if new.start_at > now() + interval '200 days' then
            raise exception 'Polazak može biti najviše 6 mjeseci unaprijed.';
        end if;
        if new.expires_at > now() + interval '200 days' then
            raise exception 'Rok za prijave može biti najviše 6 mjeseci.';
        end if;
        -- rok za prijave najkasnije u trenutku polaska
        if new.expires_at > new.start_at then
            new.expires_at := new.start_at;
        end if;
    else
        new.filled := old.filled;
        new.is_vip := old.is_vip;
        new.company_id := old.company_id;
        new.expires_at := old.expires_at;
        new.closed_at := old.closed_at;
        -- aktivan oglas poslodavac smije označiti kao popunjen ili ga otkazati, ali ne i ponovno otvoriti
        if new.status <> old.status and (old.status <> 'active' or new.status not in ('filled', 'closed')) then
            new.status := old.status;
        end if;
    end if;
    return new;
end;
$$;
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 7 - STATISTIKA (samo za ovlaštene)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * aplikacija bilježi vrijeme zadnjeg korištenja i verziju aplikacije
--  * pravo "can_view_stats" - statistiku vide samo administrator i korisnici
--    kojima to pravo dodijelite (ne mogu ga sami uključiti)
--  * funkcija app_stats() vraća samo zbirne brojke
-- =====================================================================

-- 1. Nova polja profila
alter table public.profiles add column if not exists can_view_stats boolean not null default false;
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists app_version text;

-- 2. Korisnik ta polja ne može sam mijenjati (samo preko funkcija ili iz SQL Editora)
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if new.role <> old.role then
            raise exception 'Uloga se ne može mijenjati.';
        end if;
        new.terms_version := old.terms_version;
        new.terms_accepted_at := old.terms_accepted_at;
        new.health_consent_at := old.health_consent_at;
        new.can_view_stats := old.can_view_stats;
        new.last_seen_at := old.last_seen_at;
        new.app_version := old.app_version;
    end if;
    return new;
end;
$$;

-- 3. Aplikacija pri otvaranju javi "tu sam" i svoju verziju
create or replace function public.touch_last_seen(p_version text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then return; end if;
    update public.profiles
       set last_seen_at = now(), app_version = left(coalesce(p_version, ''), 60)
     where id = auth.uid();
end;
$$;

-- 4. Zbirna statistika (bez osobnih podataka)
create or replace function public.app_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
    v_today date := (now() at time zone 'Europe/Zagreb')::date;
    v       jsonb;
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and (role = 'admin' or can_view_stats)) then
        raise exception 'Nemate pristup statistici.';
    end if;

    select jsonb_build_object(
        'generated_at', now(),
        'users', (select jsonb_build_object(
                    'total',      count(*) filter (where role <> 'admin'),
                    'workers',    count(*) filter (where role = 'worker'),
                    'employers',  count(*) filter (where role = 'employer'),
                    'new_7d',     count(*) filter (where role <> 'admin' and created_at > now() - interval '7 days'),
                    'active_1d',  count(*) filter (where role <> 'admin' and last_seen_at > now() - interval '1 day'),
                    'active_7d',  count(*) filter (where role <> 'admin' and last_seen_at > now() - interval '7 days'),
                    'active_30d', count(*) filter (where role <> 'admin' and last_seen_at > now() - interval '30 days'))
                  from public.profiles),
        'push_devices', (select count(*) from public.push_tokens),
        'versions', (select coalesce(jsonb_agg(jsonb_build_object('version', x.v, 'users', x.n) order by x.n desc), '[]')
                       from (select coalesce(nullif(app_version, ''), 'nepoznato') as v, count(*) as n
                               from public.profiles
                              where last_seen_at > now() - interval '30 days'
                              group by 1) x),
        'jobs', (select jsonb_build_object(
                    'total',      count(*),
                    'last_7d',    count(*) filter (where created_at > now() - interval '7 days'),
                    'last_30d',   count(*) filter (where created_at > now() - interval '30 days'),
                    'active_now', count(*) filter (where status = 'active' and expires_at > now() and filled < spots))
                 from public.jobs),
        'applications_30d', (select count(*) from public.applications where created_at > now() - interval '30 days'),
        'accepted_30d',     (select count(*) from public.applications where status = 'accepted' and decided_at > now() - interval '30 days'),
        -- od oglasa iz zadnjih 30 dana koji su završeni: koliki je postotak popunjen
        'fill_rate_30d', (select case when count(*) = 0 then null
                                      else round(100.0 * count(*) filter (where status = 'filled') / count(*)) end
                            from public.jobs
                           where created_at > now() - interval '30 days'
                             and (status in ('filled', 'closed') or start_at <= now())),
        -- medijan: koliko minuta od objave do prve prijave
        'median_first_application_min', (select round(percentile_cont(0.5) within group (order by t.m)::numeric)
                                           from (select extract(epoch from (min(a.created_at) - j.created_at)) / 60 as m
                                                   from public.jobs j
                                                   join public.applications a on a.job_id = j.id
                                                  where j.created_at > now() - interval '30 days'
                                                  group by j.id, j.created_at) t),
        'daily', (select jsonb_agg(jsonb_build_object(
                        'day', d.day,
                        'users', (select count(*) from public.profiles p
                                   where p.role <> 'admin' and (p.created_at at time zone 'Europe/Zagreb')::date = d.day),
                        'jobs', (select count(*) from public.jobs j
                                  where (j.created_at at time zone 'Europe/Zagreb')::date = d.day),
                        'applications', (select count(*) from public.applications a
                                          where (a.created_at at time zone 'Europe/Zagreb')::date = d.day))
                        order by d.day)
                    from (select (v_today - g)::date as day from generate_series(0, 13) g) d)
    ) into v;
    return v;
end;
$$;

-- 5. Dozvole
revoke execute on function public.touch_last_seen(text) from public, anon;
revoke execute on function public.app_stats() from public, anon;
grant execute on function public.touch_last_seen(text) to authenticated;
grant execute on function public.app_stats() to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 8 - PROVJERA TVRTKE U SUDSKOM REGISTRU
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * tvrtka pamti podatke iz Sudskog registra (službeni naziv, MBS, sjedište,
--    pravni oblik, status) i oznaku registry_ok ("🏛 Sudski registar")
--  * te podatke upisuje SAMO serverska funkcija "provjera-oib", nikad korisnik
--  * ako poslodavac promijeni OIB, provjera i plava kvačica se poništavaju
--  * jedan OIB može imati samo jedna tvrtka u aplikaciji
--  * dnevnik provjera (najviše 5 provjera na sat po korisniku)
-- =====================================================================

-- 1. Podaci iz registra
alter table public.companies add column if not exists registry_ok         boolean not null default false;
alter table public.companies add column if not exists registry_name       text;
alter table public.companies add column if not exists registry_short_name text;
alter table public.companies add column if not exists registry_mbs        text;
alter table public.companies add column if not exists registry_status     int;
alter table public.companies add column if not exists registry_address    text;
alter table public.companies add column if not exists registry_legal_form text;
alter table public.companies add column if not exists registry_checked_at timestamptz;

-- 2. Jedan OIB = jedna tvrtka
create unique index if not exists companies_oib_unique on public.companies (oib) where oib is not null;

-- 3. Zaštita: podatke iz registra mijenja samo sustav; promjena OIB-a poništava provjere
create or replace function public.protect_company_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if tg_op = 'INSERT' then
            new.verified := false;
            new.rating := null;
            new.package := 'none';
            new.registry_ok := false;
            new.registry_name := null; new.registry_short_name := null; new.registry_mbs := null;
            new.registry_status := null; new.registry_address := null; new.registry_legal_form := null;
            new.registry_checked_at := null;
        else
            new.verified := old.verified;
            new.rating := old.rating;
            new.package := old.package;
            new.owner_id := old.owner_id;
            new.registry_ok := old.registry_ok;
            new.registry_name := old.registry_name; new.registry_short_name := old.registry_short_name;
            new.registry_mbs := old.registry_mbs; new.registry_status := old.registry_status;
            new.registry_address := old.registry_address; new.registry_legal_form := old.registry_legal_form;
            new.registry_checked_at := old.registry_checked_at;
            -- novi OIB = nova provjera
            if new.oib is distinct from old.oib then
                new.verified := false;
                new.registry_ok := false;
                new.registry_name := null; new.registry_short_name := null; new.registry_mbs := null;
                new.registry_status := null; new.registry_address := null; new.registry_legal_form := null;
                new.registry_checked_at := null;
            end if;
        end if;
    end if;
    return new;
end;
$$;

-- 4. Dnevnik provjera (za ograničenje broja upita; pristupa mu samo serverska funkcija)
create table if not exists public.registry_checks (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid references public.profiles(id) on delete set null,
    oib         text not null,
    found       boolean not null default false,
    created_at  timestamptz not null default now()
);
alter table public.registry_checks enable row level security;
revoke all on public.registry_checks from anon, authenticated;

-- 5. Live feed: posada vidi i oznaku "🏛 Sudski registar"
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
           case when j.status = 'active' and (a.status is null or a.status in ('withdrawn', 'cancelled'))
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

-- 6. Dozvole
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;


-- ---------- 10. PROFILI ZA RAČUNE REGISTRIRANE PRIJE OVOG KORAKA ----------
insert into public.profiles (id, role, full_name)
select id,
       case when raw_user_meta_data->>'role' in ('worker', 'employer')
            then raw_user_meta_data->>'role' else 'worker' end,
       coalesce(raw_user_meta_data->>'full_name', '')
from auth.users
on conflict (id) do nothing;

insert into public.worker_profiles (user_id)
select id from public.profiles where role = 'worker'
on conflict (user_id) do nothing;

-- serverske funkcije (edge function) rade kao service_role
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;


-- ===================== 08 (v2.11) =====================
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


-- ===================== 09 (v2.13) =====================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 9 (v2.13) - FLOTA, UVJETI ZA POSADU, KONTAKTI
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše postojeće podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * Moja flota: plovila tvrtke (vrsta, model, duljina, godina, gosti, kabine,
--    matična marina) + zadani uvjeti za posadu (smještaj, prehrana)
--  * oglas pamti plovilo i uvjete (kopija u trenutku objave, može se razlikovati
--    po oglasu) -> posada ih vidi na kartici oglasa
--  * više kontakt brojeva tvrtke s oznakom; za svaki oglas bira se kontakt;
--    prihvaćeni kandidat vidi kontakt oglasa + glavni broj
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PLOVILA
-- ---------------------------------------------------------------------
create table if not exists public.vessels (
    id             uuid primary key default gen_random_uuid(),
    company_id     uuid not null references public.companies(id) on delete cascade,
    name           text not null check (length(name) between 1 and 60),        -- naziv ili model
    vessel_type    text not null default 'other'
                   check (vessel_type in ('sailboat','catamaran','motor_yacht','gulet','mini_cruiser','rib','other')),
    home_marina    text not null default '',
    lat            double precision,
    lng            double precision,
    length_m       numeric(5,1) check (length_m is null or length_m between 2 and 200),
    year_built     int check (year_built is null or year_built between 1900 and 2100),
    guests         int check (guests is null or guests between 0 and 500),
    cabins         int check (cabins is null or cabins between 0 and 100),
    crew_cabin     text check (crew_cabin is null or crew_cabin in ('private','shared','forepeak','saloon','ashore','none')),
    food           text check (food is null or food in ('provided','allowance','none')),
    food_allowance numeric(8,2) check (food_allowance is null or food_allowance between 0 and 1000),
    notes          text not null default '' check (length(notes) <= 300),
    created_at     timestamptz not null default now()
);
create index if not exists vessels_company_idx on public.vessels(company_id);

alter table public.vessels enable row level security;
drop policy if exists "vessels_owner" on public.vessels;
create policy "vessels_owner" on public.vessels for all to authenticated
    using (company_id = public.my_company_id() or public.is_admin())
    with check (company_id = public.my_company_id());

-- najviše 100 plovila po tvrtki (zaštita od zlouporabe)
create or replace function public.limit_vessels()
returns trigger language plpgsql set search_path = public as $$
begin
    if (select count(*) from public.vessels where company_id = new.company_id) >= 100 then
        raise exception 'Dosegnut je najveći broj plovila (100).';
    end if;
    return new;
end;
$$;
drop trigger if exists vessels_limit on public.vessels;
create trigger vessels_limit before insert on public.vessels for each row execute function public.limit_vessels();


-- ---------------------------------------------------------------------
-- 2. KONTAKTI TVRTKE (više brojeva, jedan glavni)
-- ---------------------------------------------------------------------
create table if not exists public.company_contacts (
    id          uuid primary key default gen_random_uuid(),
    company_id  uuid not null references public.companies(id) on delete cascade,
    label       text not null default '' check (length(label) <= 40),
    phone       text not null check (length(phone) between 5 and 30),
    is_main     boolean not null default false,
    created_at  timestamptz not null default now()
);
create index if not exists company_contacts_company_idx on public.company_contacts(company_id);
create unique index if not exists company_contacts_one_main on public.company_contacts(company_id) where is_main;

alter table public.company_contacts enable row level security;
drop policy if exists "company_contacts_owner" on public.company_contacts;
create policy "company_contacts_owner" on public.company_contacts for all to authenticated
    using (company_id = public.my_company_id())
    with check (company_id = public.my_company_id());

create or replace function public.limit_company_contacts()
returns trigger language plpgsql set search_path = public as $$
begin
    if (select count(*) from public.company_contacts where company_id = new.company_id) >= 5 then
        raise exception 'Najviše 5 kontakt brojeva po tvrtki.';
    end if;
    return new;
end;
$$;
drop trigger if exists company_contacts_limit on public.company_contacts;
create trigger company_contacts_limit before insert on public.company_contacts for each row execute function public.limit_company_contacts();

-- postojeći broj poslodavca postaje "Glavni kontakt"
insert into public.company_contacts (company_id, label, phone, is_main)
select c.id, 'Glavni kontakt', pc.phone, true
  from public.companies c
  join public.private_contacts pc on pc.user_id = c.owner_id
 where length(coalesce(pc.phone, '')) >= 5
   and not exists (select 1 from public.company_contacts cc where cc.company_id = c.id);


-- ---------------------------------------------------------------------
-- 3. OGLAS: plovilo, uvjeti za posadu, kontakt
-- ---------------------------------------------------------------------
alter table public.jobs add column if not exists vessel_id uuid references public.vessels(id) on delete set null;
alter table public.jobs add column if not exists vessel_type text
    check (vessel_type is null or vessel_type in ('sailboat','catamaran','motor_yacht','gulet','mini_cruiser','rib','other'));
alter table public.jobs add column if not exists vessel_length numeric(5,1) check (vessel_length is null or vessel_length between 2 and 200);
alter table public.jobs add column if not exists vessel_guests int check (vessel_guests is null or vessel_guests between 0 and 500);
alter table public.jobs add column if not exists crew_cabin text
    check (crew_cabin is null or crew_cabin in ('private','shared','forepeak','saloon','ashore','none'));
alter table public.jobs add column if not exists food text check (food is null or food in ('provided','allowance','none'));
alter table public.jobs add column if not exists food_allowance numeric(8,2) check (food_allowance is null or food_allowance between 0 and 1000);
alter table public.jobs add column if not exists contact_id uuid references public.company_contacts(id) on delete set null;

-- plovilo i kontakt oglasa moraju pripadati istoj tvrtki
create or replace function public.check_job_refs()
returns trigger language plpgsql set search_path = public as $$
begin
    if new.vessel_id is not null and not exists
       (select 1 from public.vessels v where v.id = new.vessel_id and v.company_id = new.company_id) then
        raise exception 'Odabrano plovilo ne pripada vašoj floti.';
    end if;
    if new.contact_id is not null and not exists
       (select 1 from public.company_contacts c where c.id = new.contact_id and c.company_id = new.company_id) then
        raise exception 'Odabrani kontakt ne pripada vašoj tvrtki.';
    end if;
    return new;
end;
$$;
drop trigger if exists jobs_check_refs on public.jobs;
create trigger jobs_check_refs before insert or update of vessel_id, contact_id on public.jobs
    for each row execute function public.check_job_refs();


-- ---------------------------------------------------------------------
-- 4. KONTAKT BROJEVI ZA PRIHVAĆENOG KANDIDATA
-- ---------------------------------------------------------------------
create or replace function public.get_contact_phones(p_application_id uuid)
returns table (label text, phone text, is_main boolean, for_job boolean)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
    v_app public.applications;
    v_job public.jobs;
begin
    select * into v_app from public.applications where id = p_application_id;
    if not found or v_app.status <> 'accepted' or v_app.worker_id <> auth.uid() then
        raise exception 'Kontakt je dostupan tek nakon prihvaćanja prijave.';
    end if;
    select * into v_job from public.jobs where id = v_app.job_id;

    return query
        select cc.label, cc.phone, cc.is_main, (cc.id = v_job.contact_id)
          from public.company_contacts cc
         where cc.company_id = v_job.company_id
           and (cc.id = v_job.contact_id or cc.is_main)
         order by (cc.id = v_job.contact_id) desc, cc.is_main desc;
end;
$$;
revoke execute on function public.get_contact_phones(uuid) from public, anon;
grant execute on function public.get_contact_phones(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 5. LIVE FEED: uvjeti i podaci o plovilu na kartici oglasa
-- ---------------------------------------------------------------------
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz,
    vessel_type text, vessel_length numeric, vessel_guests int, crew_cabin text, food text, food_allowance numeric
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
           j.closed_at,
           j.vessel_type, j.vessel_length, j.vessel_guests, j.crew_cabin, j.food, j.food_allowance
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
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;


-- ---------------------------------------------------------------------
-- 6. GDPR: izvoz podataka uključuje flotu i kontakte tvrtke
-- ---------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language sql stable security definer set search_path = public
as $$
    select jsonb_build_object(
        'izvezeno', now(),
        'racun', (select jsonb_build_object('email', u.email, 'registriran', u.created_at) from auth.users u where u.id = auth.uid()),
        'profil', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
        'profil_posade', (select to_jsonb(w) from public.worker_profiles w where w.user_id = auth.uid()),
        'kontakt', (select to_jsonb(c) from public.private_contacts c where c.user_id = auth.uid()),
        'tvrtka', (select to_jsonb(c) from public.companies c where c.owner_id = auth.uid()),
        'kontakti_tvrtke', (select coalesce(jsonb_agg(to_jsonb(cc)), '[]') from public.company_contacts cc
                             join public.companies c on c.id = cc.company_id where c.owner_id = auth.uid()),
        'flota', (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from public.vessels v
                   join public.companies c on c.id = v.company_id where c.owner_id = auth.uid()),
        'licence', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.certificates c where c.user_id = auth.uid()),
        'prijave_na_oglase', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'oglas', j.title, 'pocetak', j.start_at, 'kraj', j.end_at,
                                  'status', a.status, 'prijavljeno', a.created_at)), '[]')
                                from public.applications a join public.jobs j on j.id = a.job_id
                               where a.worker_id = auth.uid()),
        'moji_oglasi', (select coalesce(jsonb_agg(to_jsonb(j)), '[]')
                          from public.jobs j join public.companies c on c.id = j.company_id
                         where c.owner_id = auth.uid()),
        'nedostupni_dani', (select coalesce(jsonb_agg(u.day order by u.day), '[]') from public.worker_unavailability u where u.user_id = auth.uid()),
        'moje_prijave_sadrzaja', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.reports r where r.reporter_id = auth.uid())
    );
$$;


-- ---------------------------------------------------------------------
-- 7. DOZVOLE (nove tablice)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.vessels to authenticated, service_role;
grant select, insert, update, delete on public.company_contacts to authenticated, service_role;

-- provjera
select (select count(*) from public.vessels) as plovila,
       (select count(*) from public.company_contacts) as kontakti_tvrtki;


-- ===================== 10 (v2.18) =====================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 10 (v2.18) - ADMIN: UPRAVLJANJE KORISNICIMA
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * admin_list_users(): popis svih korisnika s emailom, statusom,
--    tvrtkom i aktivnošću (samo za admina)
--  * admin_audit: zapisnik tko je koga i kada blokirao / obrisao i zašto
--  * blokiranje i brisanje radi serverska funkcija "admin-korisnici"
--    (ona jedina smije brisati račune i datoteke iz pohrane)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ZAPISNIK ADMINISTRATORSKIH RADNJI
-- ---------------------------------------------------------------------
create table if not exists public.admin_audit (
    id           uuid primary key default gen_random_uuid(),
    admin_id     uuid references public.profiles(id) on delete set null,
    admin_email  text not null default '',
    action       text not null check (action in ('block', 'unblock', 'delete', 'verify_company', 'unverify_company')),
    target_id    uuid,                       -- ostaje i nakon brisanja korisnika (bez veze na profil)
    target_email text not null default '',
    reason       text not null default '' check (length(reason) <= 300),
    created_at   timestamptz not null default now()
);
create index if not exists admin_audit_created_idx on public.admin_audit (created_at desc);

alter table public.admin_audit enable row level security;
drop policy if exists "admin_audit_admin_read" on public.admin_audit;
create policy "admin_audit_admin_read" on public.admin_audit for select to authenticated
    using (public.is_admin());
-- upisuje samo serverska funkcija (service_role) i admin_log() ispod
grant select on public.admin_audit to authenticated;
grant select, insert on public.admin_audit to service_role;


-- admin bilježi verifikaciju / skidanje verifikacije tvrtke
create or replace function public.admin_log(p_action text, p_target uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    if p_action not in ('verify_company', 'unverify_company') then
        raise exception 'Nepoznata radnja.';
    end if;
    insert into public.admin_audit (admin_id, admin_email, action, target_id, target_email, reason)
    select auth.uid(),
           coalesce((select email from auth.users where id = auth.uid()), ''),
           p_action, p_target,
           coalesce((select email from auth.users where id = p_target), ''),
           left(coalesce(p_reason, ''), 300);
end;
$$;


-- ---------------------------------------------------------------------
-- 2. POPIS SVIH KORISNIKA (samo admin)
-- ---------------------------------------------------------------------
drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (
    id                uuid,
    email             text,
    full_name         text,
    role              text,
    created_at        timestamptz,
    last_sign_in_at   timestamptz,
    email_confirmed   boolean,
    blocked           boolean,
    company_id        uuid,
    company_name      text,
    company_oib       text,
    company_base      text,
    company_verified  boolean,
    registry_ok       boolean,
    worker_verified   boolean,
    quit_count        int,
    vessels           int,
    jobs_active       int,
    jobs_total        int,
    applications      int,
    certificates      int,
    certs_pending     int,
    reports_against   int
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select p.id,
           u.email::text,
           p.full_name,
           p.role,
           p.created_at,
           u.last_sign_in_at,
           (u.email_confirmed_at is not null),
           coalesce(u.banned_until > now(), false),
           c.id,
           c.name,
           c.oib,
           c.base,
           coalesce(c.verified, false),
           coalesce(c.registry_ok, false),
           coalesce(w.verified, false),
           coalesce(w.quit_count, 0),
           (select count(*)::int from public.vessels v where v.company_id = c.id),
           (select count(*)::int from public.jobs j where j.company_id = c.id and j.status = 'active'),
           (select count(*)::int from public.jobs j where j.company_id = c.id),
           (select count(*)::int from public.applications a where a.worker_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id and ce.status = 'pending'),
           (select count(*)::int from public.reports r
             where r.reported_user_id = p.id
                or r.job_id in (select j.id from public.jobs j where j.company_id = c.id))
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.companies c on c.owner_id = p.id
      left join public.worker_profiles w on w.user_id = p.id
     order by p.created_at desc;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. DOZVOLE
-- ---------------------------------------------------------------------
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.admin_log(text, uuid, text) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_log(text, uuid, text) to authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;


-- ===================== 11 (v2.20) =====================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 11 (v2.20) - PLOVILO: KATEGORIJA, MODEL, IME
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * plovilo ima odvojeno: kategoriju (vessel_type), MODEL (obavezno, npr.
--    "Lagoon 42") i IME (neobavezno, npr. "Bella"). Prikaz: "Lagoon 42 · Bella"
--  * dosadašnji "naziv" prelazi u MODEL (poslodavac ga može doraditi)
--  * nova kategorija: Gliser (speedboat)
--  * kad se plovilu promijeni model, ime ili kategorija, promjena se automatski
--    prenosi na sve oglase vezane uz to plovilo (uvjeti u oglasu ostaju kakvi su bili)
-- =====================================================================


-- 1. MODEL i IME
alter table public.vessels add column if not exists model text not null default '';
alter table public.vessels drop constraint if exists vessels_name_check;

-- dosadašnji naziv -> model (samo jednom: dok model nije upisan)
update public.vessels set model = name, name = '' where model = '' and name <> '';

alter table public.vessels drop constraint if exists vessels_model_check;
alter table public.vessels add constraint vessels_model_check check (length(model) between 1 and 60);
alter table public.vessels add constraint vessels_name_check check (length(name) <= 60);
alter table public.vessels alter column name set default '';


-- 2. NOVA KATEGORIJA: GLISER
alter table public.vessels drop constraint if exists vessels_vessel_type_check;
alter table public.vessels add constraint vessels_vessel_type_check
    check (vessel_type in ('sailboat','catamaran','motor_yacht','speedboat','gulet','mini_cruiser','rib','other'));
alter table public.jobs drop constraint if exists jobs_vessel_type_check;
alter table public.jobs add constraint jobs_vessel_type_check
    check (vessel_type is null or vessel_type in ('sailboat','catamaran','motor_yacht','speedboat','gulet','mini_cruiser','rib','other'));


-- 3. PRIKAZ "Model · Ime"
create or replace function public.vessel_display(p_model text, p_name text)
returns text
language sql immutable
as $$
    select left(case when coalesce(trim(p_name), '') = '' then coalesce(trim(p_model), '')
                     else trim(p_model) || ' · ' || trim(p_name) end, 80);
$$;


-- 4. PROMJENA PLOVILA -> OGLASI VEZANI UZ NJEGA
create or replace function public.sync_vessel_to_jobs()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if new.model is distinct from old.model or new.name is distinct from old.name
       or new.vessel_type is distinct from old.vessel_type then
        update public.jobs
           set vessel = public.vessel_display(new.model, new.name),
               vessel_type = new.vessel_type
         where vessel_id = new.id;
    end if;
    return new;
end;
$$;

drop trigger if exists vessels_sync_jobs on public.vessels;
create trigger vessels_sync_jobs after update on public.vessels
    for each row execute function public.sync_vessel_to_jobs();

revoke execute on function public.sync_vessel_to_jobs() from public, anon, authenticated;


-- 5. JEDNOM: postojeći oglasi dobivaju trenutni naziv svog plovila
update public.jobs j
   set vessel = public.vessel_display(v.model, v.name),
       vessel_type = v.vessel_type
  from public.vessels v
 where j.vessel_id = v.id
   and (j.vessel is distinct from public.vessel_display(v.model, v.name) or j.vessel_type is distinct from v.vessel_type);


-- provjera
select model, name, public.vessel_display(model, name) as prikaz, vessel_type from public.vessels order by model;


-- ===================== 12 (v2.22) =====================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 12 (v2.22) - POSLOVI U BAZI
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * poslovi "u bazi" (čistačica, serviser, base manager, TEHNIČAR - novo):
--    bez plovila i uvjeta za posadu, nego UGOVOR na određeno (broj mjeseci)
--    ili neodređeno + NAPOMENA (opis posla)
--  * plaća može biti i PO SATU
--  * poslovi "na moru" (skiper, hostesa, kuhar, mornar) ostaju isti
-- =====================================================================

-- 1. nova zanimanja i jedinica plaće
alter table public.jobs drop constraint if exists jobs_category_check;
alter table public.jobs add constraint jobs_category_check
    check (category in ('skipper','hostess','chef','deckhand','cleaner','mechanic','basemanager','technician','wellness'));
alter table public.jobs drop constraint if exists jobs_pay_unit_check;
alter table public.jobs add constraint jobs_pay_unit_check
    check (pay_unit in ('hour', 'day', 'week', 'month'));

-- 2. ugovor i napomena
alter table public.jobs add column if not exists contract text;          -- null = posao na moru
alter table public.jobs add column if not exists contract_months int;    -- samo za "određeno"
alter table public.jobs add column if not exists notes text not null default '';

alter table public.jobs drop constraint if exists jobs_contract_check;
alter table public.jobs add constraint jobs_contract_check check (
       (contract is null and contract_months is null)
    or (contract = 'permanent' and contract_months is null)
    or (contract = 'fixed' and contract_months between 1 and 12));
alter table public.jobs drop constraint if exists jobs_notes_check;
alter table public.jobs add constraint jobs_notes_check check (length(notes) <= 1000);

-- 3. LIVE FEED vraća i ugovor i napomenu
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz,
    vessel_type text, vessel_length numeric, vessel_guests int, crew_cabin text, food text, food_allowance numeric,
    contract text, contract_months int, notes text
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
           j.closed_at,
           j.vessel_type, j.vessel_length, j.vessel_guests, j.crew_cabin, j.food, j.food_allowance,
           j.contract, j.contract_months, j.notes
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
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;


-- ===================== 13 (v2.25) =====================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 13 (v2.25) - DOJMOVI + BRISANJE NEAKTIVNIH RAČUNA
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * feedback: korisnici šalju "Greška" / "Prijedlog" iz aplikacije, admin ih vidi
--  * neaktivni računi: nakon 23 mj. neaktivnosti e-mail upozorenje, a ako se korisnik
--    ni u 30 dana ne prijavi, račun se briše (ukupno ~24 mj., kako piše u Politici)
--    Posao obavlja serverska funkcija "ciscenje-racuna" (jednom dnevno, pg_cron).
--  * administratorski zapisnik čuva se 3 godine
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. DOJMOVI I PRIJAVE GREŠAKA
-- ---------------------------------------------------------------------
create table if not exists public.feedback (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid references public.profiles(id) on delete set null,   -- nakon brisanja računa ostaje anonimno
    role        text not null default '',
    kind        text not null check (kind in ('bug', 'idea', 'other')),
    message     text not null check (length(message) between 3 and 2000),
    app_version text not null default '' check (length(app_version) <= 80),
    platform    text not null default '' check (length(platform) <= 80),
    screen      text not null default '' check (length(screen) <= 80),
    status      text not null default 'new' check (status in ('new', 'done')),
    admin_note  text not null default '' check (length(admin_note) <= 500),
    created_at  timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own" on public.feedback for insert to authenticated
    with check (user_id = auth.uid() and status = 'new' and admin_note = '');
drop policy if exists "feedback_select" on public.feedback;
create policy "feedback_select" on public.feedback for select to authenticated
    using (user_id = auth.uid() or public.is_admin());
drop policy if exists "feedback_admin_update" on public.feedback;
create policy "feedback_admin_update" on public.feedback for update to authenticated
    using (public.is_admin());
drop policy if exists "feedback_admin_delete" on public.feedback;
create policy "feedback_admin_delete" on public.feedback for delete to authenticated
    using (public.is_admin());
grant select, insert, update, delete on public.feedback to authenticated;

-- zaštita od zatrpavanja: najviše 10 poruka dnevno po korisniku; uloga se upisuje sama
create or replace function public.feedback_before_insert()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if (select count(*) from public.feedback
         where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
        raise exception 'Danas ste poslali već 10 poruka. Hvala! Pokušajte sutra.';
    end if;
    new.role := coalesce((select role from public.profiles where id = new.user_id), '');
    return new;
end;
$$;
drop trigger if exists feedback_before_insert on public.feedback;
create trigger feedback_before_insert before insert on public.feedback
    for each row execute function public.feedback_before_insert();


-- ---------------------------------------------------------------------
-- 2. NEAKTIVNI RAČUNI
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists inactive_warned_at timestamptz;

-- korisnik ne može sam mijenjati oznaku upozorenja
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if new.role <> old.role then
            raise exception 'Uloga se ne može mijenjati.';
        end if;
        new.terms_version := old.terms_version;
        new.terms_accepted_at := old.terms_accepted_at;
        new.health_consent_at := old.health_consent_at;
        new.can_view_stats := old.can_view_stats;
        new.last_seen_at := old.last_seen_at;
        new.app_version := old.app_version;
        new.inactive_warned_at := old.inactive_warned_at;
    end if;
    return new;
end;
$$;

-- čim se korisnik ponovno javi, upozorenje se poništava
create or replace function public.touch_last_seen(p_version text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then return; end if;
    update public.profiles
       set last_seen_at = now(), app_version = left(coalesce(p_version, ''), 60), inactive_warned_at = null
     where id = auth.uid();
end;
$$;

-- Koga treba upozoriti, a koga obrisati (poziva samo serverska funkcija ciscenje-racuna)
--   zadnja aktivnost = najkasnije od: otvaranje aplikacije, prijava, registracija
drop function if exists public.inactive_accounts_due();
create or replace function public.inactive_accounts_due()
returns table (stage text, id uuid, email text, full_name text, last_active timestamptz, warned_at timestamptz)
language plpgsql security definer set search_path = public
as $$
begin
    -- netko se u međuvremenu prijavio (bez otvaranja aplikacije) -> poništi upozorenje
    update public.profiles p
       set inactive_warned_at = null
      from auth.users u
     where u.id = p.id and p.inactive_warned_at is not null
       and u.last_sign_in_at > p.inactive_warned_at;

    return query
    with a as (
        select p.id, u.email::text as email, p.full_name, p.inactive_warned_at,
               greatest(coalesce(p.last_seen_at, p.created_at), coalesce(u.last_sign_in_at, p.created_at), p.created_at) as last_active
          from public.profiles p
          join auth.users u on u.id = p.id
         where p.role <> 'admin'
    )
    select 'warn'::text, a.id, a.email, a.full_name, a.last_active, a.inactive_warned_at
      from a
     where a.inactive_warned_at is null and a.last_active < now() - interval '23 months'
    union all
    select 'delete'::text, a.id, a.email, a.full_name, a.last_active, a.inactive_warned_at
      from a
     where a.inactive_warned_at is not null
       and a.inactive_warned_at < now() - interval '30 days'
       and a.last_active < a.inactive_warned_at;
end;
$$;

create or replace function public.mark_inactive_warned(p_ids uuid[])
returns void
language sql security definer set search_path = public
as $$
    update public.profiles set inactive_warned_at = now() where id = any(p_ids);
$$;

-- administratorski zapisnik: čuva se 3 godine
create or replace function public.purge_old_admin_audit()
returns int
language sql security definer set search_path = public
as $$
    with d as (delete from public.admin_audit where created_at < now() - interval '3 years' returning 1)
    select count(*)::int from d;
$$;

-- zapisnik prihvaća i automatsko brisanje
alter table public.admin_audit drop constraint if exists admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
    check (action in ('block', 'unblock', 'delete', 'verify_company', 'unverify_company', 'auto_delete_inactive'));

revoke execute on function public.inactive_accounts_due() from public, anon, authenticated;
revoke execute on function public.mark_inactive_warned(uuid[]) from public, anon, authenticated;
revoke execute on function public.purge_old_admin_audit() from public, anon, authenticated;
grant execute on function public.inactive_accounts_due() to service_role;
grant execute on function public.mark_inactive_warned(uuid[]) to service_role;
grant execute on function public.purge_old_admin_audit() to service_role;

-- izvoz podataka: i poslani dojmovi
-- (export_my_data ostaje kakav je; dojmovi nisu osobni profil, a korisnik ih vidi u aplikaciji)


-- ---------------------------------------------------------------------
-- 3. DOZVOLE ZA SERVERSKE FUNKCIJE
-- ---------------------------------------------------------------------
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;


-- ---------------------------------------------------------------------
-- 4. DNEVNO POKRETANJE (pg_cron) - u 03:15 UTC
--    Ključ se čita iz Supabase Vaulta (sprema se posebnom naredbom, vidi PROCITAJ_ME),
--    pa ga nema u ovoj datoteci.
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
    perform cron.unschedule('nautistaff-ciscenje-racuna')
      where exists (select 1 from cron.job where jobname = 'nautistaff-ciscenje-racuna');
    perform cron.schedule('nautistaff-ciscenje-racuna', '15 3 * * *', $job$
        select net.http_post(
            url     := 'https://suefcxhphcryztwwxiyq.supabase.co/functions/v1/ciscenje-racuna',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'nautistaff_cron_key' limit 1)),
            body    := '{}'::jsonb
        );
    $job$);
end $$;

-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 14 (v2.27) - ZADNJA AKTIVNOST U ADMINU
-- admin_list_users() dodatno vraća last_seen_at (zadnje korištenje aplikacije,
-- s točnim vremenom) i app_version (verzija aplikacije kod zadnjeg korištenja).
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (
    id                uuid,
    email             text,
    full_name         text,
    role              text,
    created_at        timestamptz,
    last_sign_in_at   timestamptz,
    email_confirmed   boolean,
    blocked           boolean,
    company_id        uuid,
    company_name      text,
    company_oib       text,
    company_base      text,
    company_verified  boolean,
    registry_ok       boolean,
    worker_verified   boolean,
    quit_count        int,
    vessels           int,
    jobs_active       int,
    jobs_total        int,
    applications      int,
    certificates      int,
    certs_pending     int,
    reports_against   int,
    last_seen_at      timestamptz,
    app_version       text
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select p.id,
           u.email::text,
           p.full_name,
           p.role,
           p.created_at,
           u.last_sign_in_at,
           (u.email_confirmed_at is not null),
           coalesce(u.banned_until > now(), false),
           c.id,
           c.name,
           c.oib,
           c.base,
           coalesce(c.verified, false),
           coalesce(c.registry_ok, false),
           coalesce(w.verified, false),
           coalesce(w.quit_count, 0),
           (select count(*)::int from public.vessels v where v.company_id = c.id),
           (select count(*)::int from public.jobs j where j.company_id = c.id and j.status = 'active'),
           (select count(*)::int from public.jobs j where j.company_id = c.id),
           (select count(*)::int from public.applications a where a.worker_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id and ce.status = 'pending'),
           (select count(*)::int from public.reports r
             where r.reported_user_id = p.id
                or r.job_id in (select j.id from public.jobs j where j.company_id = c.id)),
           p.last_seen_at,
           p.app_version
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.companies c on c.owner_id = p.id
      left join public.worker_profiles w on w.user_id = p.id
     order by p.created_at desc;
end;
$$;

revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 15 (v2.31) - FOTOGRAFIJE PROFILA I MEĐUSOBNE OCJENE
--   1. fotografija profila (posada) i logo tvrtke (poslodavac) - bucket "avatars"
--   2. ocjene nakon stvarne suradnje: zvjezdice + oznake + komentar (do 300 znakova),
--      obostrano "naslijepo" (vidljivo kad ocijene oboje ili nakon 14 dana)
--   3. prijava ocjene adminu, admin može sakriti ocjenu i ukloniti fotografiju
--   4. podsjetnici (obavijest) kad se suradnja može ocijeniti
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. KOLONE
-- ---------------------------------------------------------------------
alter table public.profiles  add column if not exists avatar_path text;
alter table public.companies add column if not exists logo_path text;
alter table public.worker_profiles add column if not exists rating_count int not null default 0;
alter table public.companies       add column if not exists rating_count int not null default 0;

-- fotografija smije biti samo u vlastitoj mapi korisnika
alter table public.profiles drop constraint if exists profiles_avatar_path_check;
alter table public.profiles add constraint profiles_avatar_path_check
    check (avatar_path is null or (length(avatar_path) <= 200 and avatar_path like id::text || '/%'));
alter table public.companies drop constraint if exists companies_logo_path_check;
alter table public.companies add constraint companies_logo_path_check
    check (logo_path is null or (length(logo_path) <= 200 and logo_path like owner_id::text || '/%'));

-- ocjenu (prosjek i broj) mijenja samo sustav
create or replace function public.protect_worker_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        new.verified := old.verified;
        new.rating := old.rating;
        new.rating_count := old.rating_count;
        new.quit_count := old.quit_count;
    end if;
    new.updated_at := now();
    return new;
end;
$$;

create or replace function public.protect_company_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
    if not public.is_trusted() then
        if tg_op = 'INSERT' then
            new.verified := false;
            new.rating := null;
            new.rating_count := 0;
            new.package := 'none';
            new.registry_ok := false;
            new.registry_name := null; new.registry_short_name := null; new.registry_mbs := null;
            new.registry_status := null; new.registry_address := null; new.registry_legal_form := null;
            new.registry_checked_at := null;
        else
            new.verified := old.verified;
            new.rating := old.rating;
            new.rating_count := old.rating_count;
            new.package := old.package;
            new.owner_id := old.owner_id;
            new.registry_ok := old.registry_ok;
            new.registry_name := old.registry_name; new.registry_short_name := old.registry_short_name;
            new.registry_mbs := old.registry_mbs; new.registry_status := old.registry_status;
            new.registry_address := old.registry_address; new.registry_legal_form := old.registry_legal_form;
            new.registry_checked_at := old.registry_checked_at;
            -- novi OIB = nova provjera
            if new.oib is distinct from old.oib then
                new.verified := false;
                new.registry_ok := false;
                new.registry_name := null; new.registry_short_name := null; new.registry_mbs := null;
                new.registry_status := null; new.registry_address := null; new.registry_legal_form := null;
                new.registry_checked_at := null;
            end if;
        end if;
    end if;
    return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. STORAGE: bucket "avatars" (javno čitanje, najviše 3 MB, samo slike)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
   set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "avatars_own_insert" on storage.objects;
drop policy if exists "avatars_own_select" on storage.objects;
drop policy if exists "avatars_own_update" on storage.objects;
drop policy if exists "avatars_own_delete" on storage.objects;
create policy "avatars_own_insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_own_select" on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "avatars_own_update" on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_own_delete" on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------------------------------------------------------------------
-- 3. OCJENE
-- ---------------------------------------------------------------------
create table if not exists public.ratings (
    id             uuid primary key default gen_random_uuid(),
    application_id uuid not null references public.applications(id) on delete cascade,
    job_id         uuid references public.jobs(id) on delete set null,
    company_id     uuid references public.companies(id) on delete cascade,
    rater_id       uuid references public.profiles(id) on delete set null,
    ratee_id       uuid not null references public.profiles(id) on delete cascade,
    direction      text not null check (direction in ('worker_to_company', 'company_to_worker')),
    stars          int  not null check (stars between 1 and 5),
    tags           text[] not null default '{}' check (cardinality(tags) <= 8),
    comment        text not null default '' check (length(comment) <= 300),
    created_at     timestamptz not null default now(),
    revealed_at    timestamptz,                 -- null = još "naslijepo"
    hidden         boolean not null default false,
    unique (application_id, direction)
);
create index if not exists ratings_ratee_idx on public.ratings (ratee_id, direction);
create index if not exists ratings_company_idx on public.ratings (company_id, direction);

alter table public.ratings enable row level security;
drop policy if exists "ratings_select" on public.ratings;
-- vidljive su otkrivene i nesakrivene ocjene; svoju (danu) ocjenu autor vidi uvijek; admin sve
create policy "ratings_select" on public.ratings for select to authenticated
    using (rater_id = auth.uid() or public.is_admin() or (revealed_at is not null and not hidden));
grant select on public.ratings to authenticated;
-- upis samo preko funkcije submit_rating (nema insert/update/delete pravila za korisnike)

-- od kada se suradnja smije ocijeniti: kraj posla, a kod dugih poslova (npr. u bazi) 30 dana od početka
create or replace function public.rating_opens_at(p_start timestamptz, p_end timestamptz)
returns timestamptz
language sql immutable
as $$
    select least(coalesce(p_end, p_start), p_start + interval '30 days');
$$;

-- prosjek i broj ocjena za korisnika (posada) i njegovu tvrtku (poslodavac)
create or replace function public.refresh_ratings(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    update public.worker_profiles w
       set rating = s.avg, rating_count = s.cnt
      from (select round(avg(stars)::numeric, 1) as avg, count(*)::int as cnt
              from public.ratings
             where ratee_id = p_user and direction = 'company_to_worker'
               and revealed_at is not null and not hidden) s
     where w.user_id = p_user;

    update public.companies c
       set rating = s.avg, rating_count = s.cnt
      from (select round(avg(r.stars)::numeric, 1) as avg, count(*)::int as cnt
              from public.ratings r
              join public.companies c2 on c2.id = r.company_id
             where c2.owner_id = p_user and r.direction = 'worker_to_company'
               and r.revealed_at is not null and not r.hidden) s
     where c.owner_id = p_user;
end;
$$;

-- predaja ocjene
create or replace function public.submit_rating(p_application uuid, p_stars int, p_tags text[], p_comment text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
    v record;
    v_dir text;
    v_ratee uuid;
    v_other uuid;
    v_opens timestamptz;
    v_both boolean;
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    if p_stars is null or p_stars < 1 or p_stars > 5 then raise exception 'Odaberite od 1 do 5 zvjezdica.'; end if;
    if length(coalesce(p_comment, '')) > 300 then raise exception 'Komentar može imati najviše 300 znakova.'; end if;

    select a.id, a.worker_id, a.status, j.id as job_id, j.title, j.start_at, j.end_at,
           c.id as company_id, c.owner_id, c.name as company_name, p.full_name as worker_name
      into v
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      join public.profiles p on p.id = a.worker_id
     where a.id = p_application;
    if not found then raise exception 'Suradnja nije pronađena.'; end if;
    if v.status <> 'accepted' then raise exception 'Ocjenjuje se samo prihvaćena suradnja.'; end if;

    v_opens := public.rating_opens_at(v.start_at, v.end_at);
    if v_opens > now() then raise exception 'Suradnju možete ocijeniti nakon završetka posla.'; end if;
    if v_opens < now() - interval '60 days' then raise exception 'Rok za ocjenu (60 dana) je istekao.'; end if;

    if auth.uid() = v.worker_id then
        v_dir := 'worker_to_company'; v_ratee := v.owner_id; v_other := v.owner_id;
    elsif auth.uid() = v.owner_id then
        v_dir := 'company_to_worker'; v_ratee := v.worker_id; v_other := v.worker_id;
    else
        raise exception 'Ne možete ocijeniti ovu suradnju.';
    end if;

    if exists (select 1 from public.ratings where application_id = p_application and direction = v_dir) then
        raise exception 'Ovu suradnju ste već ocijenili.';
    end if;

    insert into public.ratings (application_id, job_id, company_id, rater_id, ratee_id, direction, stars, tags, comment)
    values (p_application, v.job_id, v.company_id, auth.uid(), v_ratee, v_dir, p_stars,
            coalesce((select array_agg(left(t, 40)) from unnest(coalesce(p_tags, '{}')) t where length(trim(t)) > 0), '{}'),
            trim(coalesce(p_comment, '')));

    -- obje strane ocijenile -> otkrij obje ocjene
    v_both := exists (select 1 from public.ratings where application_id = p_application and direction <> v_dir);
    if v_both then
        update public.ratings set revealed_at = now() where application_id = p_application and revealed_at is null;
        perform public.refresh_ratings(v.worker_id);
        perform public.refresh_ratings(v.owner_id);
    else
        -- javi drugoj strani da i ona ocijeni
        perform public.send_push(array[v_other],
            'Ocijenjeni ste',
            case when v_dir = 'worker_to_company'
                 then v.worker_name || ' je ocijenio/la suradnju. Ocijenite i vi da obje ocjene postanu vidljive.'
                 else v.company_name || ' je ocijenio suradnju. Ocijenite i vi da obje ocjene postanu vidljive.' end,
            jsonb_build_object('type', 'rating', 'application_id', p_application));
    end if;
    return 'ok';
end;
$$;
revoke execute on function public.submit_rating(uuid, int, text[], text) from public, anon;
grant execute on function public.submit_rating(uuid, int, text[], text) to authenticated;

-- suradnje koje čekaju moju ocjenu
create or replace function public.my_pending_ratings()
returns table (
    application_id uuid, direction text, job_title text, category text,
    start_at timestamptz, end_at timestamptz, rate_until timestamptz,
    other_name text, other_photo text, company_name text
)
language sql stable security definer set search_path = public
as $$
    select a.id,
           case when a.worker_id = auth.uid() then 'worker_to_company' else 'company_to_worker' end,
           j.title, j.category, j.start_at, j.end_at,
           public.rating_opens_at(j.start_at, j.end_at) + interval '60 days',
           case when a.worker_id = auth.uid() then c.name else p.full_name end,
           case when a.worker_id = auth.uid() then c.logo_path else p.avatar_path end,
           c.name
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      join public.profiles p on p.id = a.worker_id
     where auth.uid() is not null
       and (a.worker_id = auth.uid() or c.owner_id = auth.uid())
       and a.status = 'accepted'
       and public.rating_opens_at(j.start_at, j.end_at) <= now()
       and public.rating_opens_at(j.start_at, j.end_at) > now() - interval '60 days'
       and not exists (select 1 from public.ratings r
                        where r.application_id = a.id
                          and r.direction = case when a.worker_id = auth.uid() then 'worker_to_company' else 'company_to_worker' end)
     order by j.end_at desc nulls last;
$$;
revoke execute on function public.my_pending_ratings() from public, anon;
grant execute on function public.my_pending_ratings() to authenticated;

-- vidljive ocjene za korisnika (posada: ocjene poslodavaca; poslodavac: ocjene posade)
create or replace function public.ratings_for(p_user uuid)
returns table (
    id uuid, direction text, stars int, tags text[], comment text, created_at timestamptz,
    job_title text, category text, job_end timestamptz, rater_name text, rater_photo text
)
language sql stable security definer set search_path = public
as $$
    select r.id, r.direction, r.stars, r.tags, r.comment, r.created_at,
           j.title, j.category, coalesce(j.end_at, j.start_at),
           case when r.direction = 'company_to_worker' then c.name else coalesce(p.full_name, 'Bivši korisnik') end,
           case when r.direction = 'company_to_worker' then c.logo_path else p.avatar_path end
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

-- dnevni posao: otkrij ocjene starije od 14 dana + podsjetnik za suradnje koje su se upravo otvorile
create or replace function public.ratings_daily()
returns void
language plpgsql security definer set search_path = public
as $$
declare
    u uuid;
    rec record;
begin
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

    for rec in
        select a.id, a.worker_id, c.owner_id, c.name as company_name, p.full_name as worker_name
          from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.companies c on c.id = j.company_id
          join public.profiles p on p.id = a.worker_id
         where a.status = 'accepted'
           and public.rating_opens_at(j.start_at, j.end_at) <= now()
           and public.rating_opens_at(j.start_at, j.end_at) > now() - interval '1 day'
    loop
        perform public.send_push(array[rec.worker_id], 'Ocijenite suradnju',
            'Kako je bilo kod ' || rec.company_name || '? Ocjena pomaže drugoj posadi.',
            jsonb_build_object('type', 'rating', 'application_id', rec.id));
        perform public.send_push(array[rec.owner_id], 'Ocijenite suradnju',
            'Kako je bilo raditi s ' || rec.worker_name || '? Ocjena pomaže drugim poslodavcima.',
            jsonb_build_object('type', 'rating', 'application_id', rec.id));
    end loop;
end;
$$;
revoke execute on function public.ratings_daily() from public, anon, authenticated;

do $$
begin
    perform cron.unschedule('nautistaff-ocjene');
exception when others then null;
end $$;
do $$
begin
    perform cron.schedule('nautistaff-ocjene', '0 9 * * *', 'select public.ratings_daily()');
exception when others then
    raise notice 'pg_cron nije dostupan: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 4. PRIJAVA OCJENE, ADMIN: SAKRIJ OCJENU / UKLONI FOTOGRAFIJU
-- ---------------------------------------------------------------------
alter table public.reports add column if not exists rating_id uuid references public.ratings(id) on delete set null;
drop policy if exists "reports_insert_own" on public.reports;
create policy "reports_insert_own" on public.reports for insert to authenticated
    with check (reporter_id = auth.uid() and status = 'open'
                and (job_id is not null or reported_user_id is not null or rating_id is not null));

alter table public.admin_audit drop constraint if exists admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
    check (action in ('block', 'unblock', 'delete', 'verify_company', 'unverify_company', 'auto_delete_inactive',
                      'hide_rating', 'show_rating', 'remove_photo'));

create or replace function public.admin_set_rating_hidden(p_rating uuid, p_hidden boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
declare v_ratee uuid;
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    update public.ratings set hidden = p_hidden where id = p_rating returning ratee_id into v_ratee;
    if v_ratee is null then raise exception 'Ocjena nije pronađena.'; end if;
    perform public.refresh_ratings(v_ratee);
    insert into public.admin_audit (admin_id, action, target_id, reason)
    values (auth.uid(), case when p_hidden then 'hide_rating' else 'show_rating' end, v_ratee, left(coalesce(p_reason, ''), 300));
end;
$$;
revoke execute on function public.admin_set_rating_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_rating_hidden(uuid, boolean, text) to authenticated;

-- briše samo poveznicu; datoteku briše aplikacija (admin ima pravo brisanja u bucketu avatars)
create or replace function public.admin_remove_photo(p_user uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    update public.profiles set avatar_path = null where id = p_user;
    update public.companies set logo_path = null where owner_id = p_user;
    insert into public.admin_audit (admin_id, action, target_id, reason)
    values (auth.uid(), 'remove_photo', p_user, left(coalesce(p_reason, ''), 300));
end;
$$;
revoke execute on function public.admin_remove_photo(uuid, text) from public, anon;
grant execute on function public.admin_remove_photo(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. OGLASI: logo tvrtke i broj ocjena u live_feed
-- ---------------------------------------------------------------------
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz,
    vessel_type text, vessel_length numeric, vessel_guests int, crew_cabin text, food text, food_allowance numeric,
    contract text, contract_months int, notes text,
    company_logo text, company_rating_count int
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
           j.closed_at,
           j.vessel_type, j.vessel_length, j.vessel_guests, j.crew_cabin, j.food, j.food_allowance,
           j.contract, j.contract_months, j.notes,
           c.logo_path, c.rating_count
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
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------
-- 6. BRISANJE RAČUNA: maknuti i fotografije (edge function briše datoteke iz bucketa)
-- ---------------------------------------------------------------------
-- (vidi supabase/functions/admin-korisnici i brisanje vlastitog računa: bucket "avatars" dodan u čišćenje)

-- ---------------------------------------------------------------------
-- 7. ADMIN: popis korisnika vraća i fotografiju, logo i ocjenu
-- ---------------------------------------------------------------------
drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (
    id                uuid,
    email             text,
    full_name         text,
    role              text,
    created_at        timestamptz,
    last_sign_in_at   timestamptz,
    email_confirmed   boolean,
    blocked           boolean,
    company_id        uuid,
    company_name      text,
    company_oib       text,
    company_base      text,
    company_verified  boolean,
    registry_ok       boolean,
    worker_verified   boolean,
    quit_count        int,
    vessels           int,
    jobs_active       int,
    jobs_total        int,
    applications      int,
    certificates      int,
    certs_pending     int,
    reports_against   int,
    last_seen_at      timestamptz,
    app_version       text,
    avatar_path       text,
    logo_path         text,
    rating            numeric,
    rating_count      int
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select p.id,
           u.email::text,
           p.full_name,
           p.role,
           p.created_at,
           u.last_sign_in_at,
           (u.email_confirmed_at is not null),
           coalesce(u.banned_until > now(), false),
           c.id,
           c.name,
           c.oib,
           c.base,
           coalesce(c.verified, false),
           coalesce(c.registry_ok, false),
           coalesce(w.verified, false),
           coalesce(w.quit_count, 0),
           (select count(*)::int from public.vessels v where v.company_id = c.id),
           (select count(*)::int from public.jobs j where j.company_id = c.id and j.status = 'active'),
           (select count(*)::int from public.jobs j where j.company_id = c.id),
           (select count(*)::int from public.applications a where a.worker_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id),
           (select count(*)::int from public.certificates ce where ce.user_id = p.id and ce.status = 'pending'),
           (select count(*)::int from public.reports r
             where r.reported_user_id = p.id
                or r.job_id in (select j.id from public.jobs j where j.company_id = c.id)),
           p.last_seen_at,
           p.app_version,
           p.avatar_path,
           c.logo_path,
           case when p.role = 'employer' then c.rating else w.rating end,
           case when p.role = 'employer' then c.rating_count else w.rating_count end
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.companies c on c.owner_id = p.id
      left join public.worker_profiles w on w.user_id = p.id
     order by p.created_at desc;
end;
$$;

revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

-- ---------------------------------------------------------------------
-- 8. PREUZMI MOJE PODATKE: dodane ocjene (fotografija je već u "profil" / "tvrtka")
-- ---------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language sql stable security definer set search_path = public
as $$
    select jsonb_build_object(
        'izvezeno', now(),
        'racun', (select jsonb_build_object('email', u.email, 'registriran', u.created_at) from auth.users u where u.id = auth.uid()),
        'profil', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
        'profil_posade', (select to_jsonb(w) from public.worker_profiles w where w.user_id = auth.uid()),
        'kontakt', (select to_jsonb(c) from public.private_contacts c where c.user_id = auth.uid()),
        'tvrtka', (select to_jsonb(c) from public.companies c where c.owner_id = auth.uid()),
        'kontakti_tvrtke', (select coalesce(jsonb_agg(to_jsonb(cc)), '[]') from public.company_contacts cc
                             join public.companies c on c.id = cc.company_id where c.owner_id = auth.uid()),
        'flota', (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from public.vessels v
                   join public.companies c on c.id = v.company_id where c.owner_id = auth.uid()),
        'licence', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.certificates c where c.user_id = auth.uid()),
        'prijave_na_oglase', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'oglas', j.title, 'pocetak', j.start_at, 'kraj', j.end_at,
                                  'status', a.status, 'prijavljeno', a.created_at)), '[]')
                                from public.applications a join public.jobs j on j.id = a.job_id
                               where a.worker_id = auth.uid()),
        'moji_oglasi', (select coalesce(jsonb_agg(to_jsonb(j)), '[]')
                          from public.jobs j join public.companies c on c.id = j.company_id
                         where c.owner_id = auth.uid()),
        'nedostupni_dani', (select coalesce(jsonb_agg(u.day order by u.day), '[]') from public.worker_unavailability u where u.user_id = auth.uid()),
        'moje_prijave_sadrzaja', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.reports r where r.reporter_id = auth.uid()),
        'ocjene_koje_sam_dao', (select coalesce(jsonb_agg(jsonb_build_object(
                                    'zvjezdice', r.stars, 'oznake', r.tags, 'komentar', r.comment,
                                    'datum', r.created_at, 'otkrivena', r.revealed_at is not null)), '[]')
                                  from public.ratings r where r.rater_id = auth.uid()),
        'ocjene_koje_sam_primio', (select coalesce(jsonb_agg(jsonb_build_object(
                                    'zvjezdice', r.stars, 'oznake', r.tags, 'komentar', r.comment, 'datum', r.created_at)), '[]')
                                  from public.ratings r where r.ratee_id = auth.uid() and r.revealed_at is not null and not r.hidden)
    );
$$;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 16 (v2.41) - JEZICI S RAZINOM ZNANJA
--   posada: worker_profiles.lang_levels  = [{"c":"en","l":2}, ...]
--   oglas:  jobs.lang_req                = [{"c":"en","l":2,"req":true}, ...]
--   c = oznaka jezika (ISO, npr. en, de, it), l = razina 1..4
--   (1 = A1–A2, 2 = B1–B2, 3 = C1–C2, 4 = izvorni govornik), req = obavezno / poželjno
--   Stari tekst (worker_profiles.languages, jobs.licence) ostaje kakav je.
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

-- provjera oblika popisa jezika (najviše 12 jezika, ispravne oznake i razine)
create or replace function public.lang_list_valid(p jsonb)
returns boolean
language sql immutable
as $$
    select p is not null
       and jsonb_typeof(p) = 'array'
       and jsonb_array_length(p) <= 12
       and not exists (
             select 1 from jsonb_array_elements(p) e
              where jsonb_typeof(e) <> 'object'
                 or coalesce(e->>'c', '') !~ '^[a-z]{2,3}$'
                 or coalesce(e->>'l', '') !~ '^[1-4]$'
                 or (e ? 'req' and jsonb_typeof(e->'req') <> 'boolean')
           );
$$;

alter table public.worker_profiles add column if not exists lang_levels jsonb not null default '[]'::jsonb;
alter table public.jobs            add column if not exists lang_req    jsonb not null default '[]'::jsonb;

alter table public.worker_profiles drop constraint if exists worker_profiles_lang_levels_check;
alter table public.worker_profiles add constraint worker_profiles_lang_levels_check check (public.lang_list_valid(lang_levels));
alter table public.jobs drop constraint if exists jobs_lang_req_check;
alter table public.jobs add constraint jobs_lang_req_check check (public.lang_list_valid(lang_req));

-- ---------------------------------------------------------------------
-- live_feed: dodaje lang_req (ostalo isto kao u nadogradnji 15)
-- ---------------------------------------------------------------------
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz,
    vessel_type text, vessel_length numeric, vessel_guests int, crew_cabin text, food text, food_allowance numeric,
    contract text, contract_months int, notes text,
    company_logo text, company_rating_count int,
    lang_req jsonb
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
           j.closed_at,
           j.vessel_type, j.vessel_length, j.vessel_guests, j.crew_cabin, j.food, j.food_allowance,
           j.contract, j.contract_months, j.notes,
           c.logo_path, c.rating_count,
           j.lang_req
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
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;


-- =====================================================================
-- (v2.42) dodano iz 17_nadogradnja_obavijesti_ocjene.sql
-- =====================================================================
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


-- =====================================================================
-- (v2.43) dodano iz 18_nadogradnja_zvonce.sql
-- =====================================================================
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


-- =====================================================================
-- (v2.44) dodano iz 19_nadogradnja_blokiranje.sql
-- =====================================================================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 19 (v2.44) - BLOKIRANJE KORISNIKA
--   Googleova pravila za aplikacije sa sadržajem korisnika traže da korisnik
--   može sam blokirati drugog korisnika.
--   Kad jedan blokira drugoga (vrijedi u oba smjera):
--     - posada ne vidi oglase te tvrtke i ne dobiva obavijesti o njima
--     - posada se ne može prijaviti na oglase te tvrtke
--     - poslodavac ne vidi prijave blokirane posade (u aplikaciji)
--   Odblokirati se može u Privatnost i račun -> Blokirani korisnici.
-- NE briše podatke. Može se pokrenuti više puta.
-- =====================================================================

create table if not exists public.user_blocks (
    blocker_id uuid not null references public.profiles(id) on delete cascade,
    blocked_id uuid not null references public.profiles(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (blocker_id, blocked_id),
    check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;
drop policy if exists "user_blocks_select_own" on public.user_blocks;
create policy "user_blocks_select_own" on public.user_blocks for select to authenticated
    using (blocker_id = auth.uid());
grant select on public.user_blocks to authenticated;
-- upis i brisanje samo preko funkcija ispod

-- je li između dvoje korisnika blokada (u bilo kojem smjeru)
create or replace function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
    select p_a is not null and p_b is not null and exists (
        select 1 from public.user_blocks
         where (blocker_id = p_a and blocked_id = p_b)
            or (blocker_id = p_b and blocked_id = p_a));
$$;
revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.block_user(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    if p_user is null or p_user = auth.uid() then raise exception 'Ne možete blokirati sami sebe.'; end if;
    if exists (select 1 from public.profiles where id = p_user and role = 'admin') then
        raise exception 'Administratora nije moguće blokirati.';
    end if;
    insert into public.user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user)
    on conflict do nothing;
end;
$$;
revoke execute on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns void
language sql security definer set search_path = public
as $$
    delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
$$;
revoke execute on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- moji blokirani: za posadu ime i slika, za poslodavca naziv tvrtke i logo
create or replace function public.my_blocks()
returns table (user_id uuid, name text, photo text, is_company boolean, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
    select b.blocked_id,
           coalesce(c.name, p.full_name, 'Bivši korisnik'),
           coalesce(c.logo_path, p.avatar_path),
           c.id is not null,
           b.created_at
      from public.user_blocks b
      left join public.profiles p on p.id = b.blocked_id
      left join public.companies c on c.owner_id = b.blocked_id
     where b.blocker_id = auth.uid()
     order by b.created_at desc;
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- prijava na oglas nije moguća ako je između posade i poslodavca blokada
create or replace function public.applications_block_check()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_owner uuid;
begin
    select c.owner_id into v_owner
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = new.job_id;
    if public.is_blocked_between(new.worker_id, v_owner) then
        raise exception 'Prijava na ovaj oglas nije moguća.';
    end if;
    return new;
end;
$$;
drop trigger if exists applications_block_check on public.applications;
create trigger applications_block_check
    before insert on public.applications
    for each row execute function public.applications_block_check();

-- obavijest o novom oglasu: ne šaljemo onima koji su s tom tvrtkom u blokadi
create or replace function public.notify_new_job()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_users   uuid[];
    v_company text;
    v_owner   uuid;
begin
    select name, owner_id into v_company, v_owner from public.companies where id = new.company_id;

    select array_agg(w.user_id) into v_users
      from public.worker_profiles w
      join public.profiles p on p.id = w.user_id
     where p.role = 'worker'
       and w.available
       and (cardinality(w.categories) = 0 or new.category = any(w.categories))
       and (w.lat is null or new.lat is null
            or public.distance_km(w.lat, w.lng, new.lat, new.lng) <= 30)
       -- ne šaljemo obavijest onima koji su u tom terminu već zauzeti
       and public.booking_conflict(w.user_id, new.start_at, new.end_at, new.id) is null
       and not public.is_blocked_between(w.user_id, v_owner);

    if v_users is not null then
        perform public.send_push(
            v_users,
            case when new.is_live then '⚡ Hitna ponuda: ' else 'Nova ponuda: ' end || new.title,
            new.location_name || ' · ' || round(new.pay_amount)::text || ' € · ' || coalesce(v_company, ''),
            jsonb_build_object('type', 'job', 'job_id', new.id));
    end if;
    return null;
end;
$$;

-- ponude uživo: bez oglasa tvrtki s kojima je korisnik u blokadi
drop function if exists public.live_feed(double precision, double precision, double precision);
create function public.live_feed(p_lat double precision default null,
                                 p_lng double precision default null,
                                 p_radius_km double precision default null)
returns table (
    id uuid, company_id uuid, company_name text, company_verified boolean, company_rating numeric, company_registry boolean,
    category text, title text, vessel text, location_name text, start_at timestamptz, end_at timestamptz,
    duration text, licence text, spots int, filled int, pay_amount numeric, pay_unit text,
    tips boolean, is_live boolean, is_vip boolean, expires_at timestamptz, distance_km double precision,
    my_application_status text, conflict text, job_status text, closed_at timestamptz,
    vessel_type text, vessel_length numeric, vessel_guests int, crew_cabin text, food text, food_allowance numeric,
    contract text, contract_months int, notes text,
    company_logo text, company_rating_count int,
    lang_req jsonb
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
           j.closed_at,
           j.vessel_type, j.vessel_length, j.vessel_guests, j.crew_cabin, j.food, j.food_allowance,
           j.contract, j.contract_months, j.notes,
           c.logo_path, c.rating_count,
           j.lang_req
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
       and not public.is_blocked_between(auth.uid(), c.owner_id)
     order by (j.status = 'filled'), j.is_vip desc, j.is_live desc, j.expires_at asc;
$$;
revoke execute on function public.live_feed(double precision, double precision, double precision) from public, anon;
grant execute on function public.live_feed(double precision, double precision, double precision) to authenticated;


-- =====================================================================
-- (v2.45) dodano iz 20_nadogradnja_admin_oglasi.sql
-- =====================================================================
-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 20 (v2.45) - ADMIN: SVI OGLASI I BRISANJE
--   1) admin_list_jobs(): administrator vidi sve oglase (svi statusi)
--   2) admin_delete_job(): administrator briše oglas. S njim se brišu prijave
--      i ocjene te suradnje; prosjek ocjena se preračuna. Poslodavac dobiva
--      obavijest, a radnja se bilježi u administratorski zapisnik.
-- NE briše podatke sama po sebi. Može se pokrenuti više puta.
-- =====================================================================

alter table public.admin_audit drop constraint if exists admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
    check (action in ('block', 'unblock', 'delete', 'verify_company', 'unverify_company', 'auto_delete_inactive',
                      'hide_rating', 'show_rating', 'remove_photo', 'delete_job'));

drop function if exists public.admin_list_jobs(text, text);
create function public.admin_list_jobs(p_status text default null, p_search text default null)
returns table (
    id uuid, title text, category text, location_name text, status text,
    start_at timestamptz, end_at timestamptz, expires_at timestamptz, created_at timestamptz,
    spots int, filled int, pay_amount numeric, pay_unit text,
    company_id uuid, company_name text, company_verified boolean, owner_id uuid,
    applications int, ratings int, reports int
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select j.id, j.title, j.category, j.location_name, j.status,
           j.start_at, j.end_at, j.expires_at, j.created_at,
           j.spots, j.filled, j.pay_amount, j.pay_unit,
           c.id, c.name, c.verified, c.owner_id,
           (select count(*)::int from public.applications a where a.job_id = j.id),
           (select count(*)::int from public.ratings r where r.job_id = j.id),
           (select count(*)::int from public.reports rp where rp.job_id = j.id and rp.status = 'open')
      from public.jobs j
      join public.companies c on c.id = j.company_id
     where (p_status is null or p_status = '' or j.status = p_status)
       and (p_search is null or p_search = ''
            or j.title ilike '%' || p_search || '%'
            or c.name ilike '%' || p_search || '%'
            or j.location_name ilike '%' || p_search || '%')
     order by j.created_at desc
     limit 500;
end;
$$;
revoke execute on function public.admin_list_jobs(text, text) from public, anon;
grant execute on function public.admin_list_jobs(text, text) to authenticated;

create or replace function public.admin_delete_job(p_job uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_ratees uuid[];
    u        uuid;
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    select j.title, c.owner_id into v_title, v_owner
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_title is null then raise exception 'Oglas nije pronađen.'; end if;

    -- kome treba preračunati prosjek ocjena (ocjene se brišu zajedno s prijavama)
    select array_agg(distinct r.ratee_id) into v_ratees
      from public.ratings r
      join public.applications a on a.id = r.application_id
     where a.job_id = p_job;

    delete from public.jobs where id = p_job;   -- prijave i ocjene: on delete cascade

    if v_ratees is not null then
        foreach u in array v_ratees loop
            perform public.refresh_ratings(u);
        end loop;
    end if;

    insert into public.admin_audit (admin_id, admin_email, action, target_id, target_email, reason)
    select auth.uid(),
           coalesce((select email from auth.users where id = auth.uid()), ''),
           'delete_job', v_owner,
           coalesce((select email from auth.users where id = v_owner), ''),
           left('Oglas: ' || v_title || case when coalesce(p_reason, '') <> '' then ' · ' || p_reason else '' end, 300);

    if v_owner is not null then
        perform public.send_push(array[v_owner], 'Oglas je uklonjen',
            'Administrator je uklonio oglas „' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end,
            jsonb_build_object('type', 'job_removed'));
    end if;
end;
$$;
revoke execute on function public.admin_delete_job(uuid, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text) to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 22 - UREĐIVANJE OBJAVLJENOG OGLASA (v2.47)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--
--  * poslodavac smije urediti AKTIVAN oglas (popunjeni/završeni se ne uređuju)
--  * broj osoba ne može biti manji od broja već prihvaćenih
--  * ako je netko već PRIHVAĆEN, datum i trajanje se ne mogu mijenjati
--    (prihvaćeni je planirao baš taj termin)
--  * novi polazak ne smije biti u prošlosti; rok za prijave nikad nakon polaska
--  * notify_job_edited: prijavljeni (na čekanju i prihvaćeni) dobiju obavijest,
--    najviše jednom u 10 minuta po oglasu (da više spremanja zaredom ne šalje više obavijesti)
-- =====================================================================

alter table public.jobs add column if not exists edited_at timestamptz;

create or replace function public.protect_job_edit()
returns trigger
language plpgsql set search_path = public
as $$
declare
    v_content_changed boolean;
begin
    if public.is_trusted() then
        return new;
    end if;

    v_content_changed :=
           new.title is distinct from old.title
        or new.category is distinct from old.category
        or new.vessel is distinct from old.vessel
        or new.vessel_id is distinct from old.vessel_id
        or new.location_name is distinct from old.location_name
        or new.start_at is distinct from old.start_at
        or new.end_at is distinct from old.end_at
        or new.spots is distinct from old.spots
        or new.pay_amount is distinct from old.pay_amount
        or new.pay_unit is distinct from old.pay_unit
        or new.notes is distinct from old.notes
        or new.contract is distinct from old.contract
        or new.contract_months is distinct from old.contract_months;

    if v_content_changed and old.status <> 'active' then
        raise exception 'Uređivati se može samo aktivan oglas.';
    end if;

    if new.spots < old.filled then
        raise exception 'Broj osoba ne može biti manji od broja već prihvaćenih (%).', old.filled;
    end if;

    if (new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at)
       and exists (select 1 from public.applications a where a.job_id = old.id and a.status = 'accepted') then
        raise exception 'Netko je već prihvaćen za ovaj posao, pa se datum i trajanje ne mogu mijenjati. Za novi termin završite oglas i objavite novi.';
    end if;

    if new.start_at is distinct from old.start_at then
        if new.start_at < now() then
            raise exception 'Polazak je u prošlosti. Odaberite kasnije vrijeme.';
        end if;
        if new.start_at > now() + interval '200 days' then
            raise exception 'Polazak može biti najviše 6 mjeseci unaprijed.';
        end if;
        -- rok za prijave najkasnije u trenutku polaska
        if new.expires_at > new.start_at then
            new.expires_at := new.start_at;
        end if;
    end if;

    return new;
end;
$$;

-- okida se NAKON protect_jobs (abecedno), pa filled/expires_at već imaju stare vrijednosti
drop trigger if exists protect_jobs_edit on public.jobs;
create trigger protect_jobs_edit before update on public.jobs
    for each row execute function public.protect_job_edit();

create or replace function public.notify_job_edited(p_job uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_last   timestamptz;
    v_ids    uuid[];
begin
    select j.title, c.owner_id, j.edited_at into v_title, v_owner, v_last
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_owner is null or v_owner <> auth.uid() then
        raise exception 'Nije vaš oglas.';
    end if;

    update public.jobs set edited_at = now() where id = p_job;

    if v_last is not null and v_last > now() - interval '10 minutes' then
        return;   -- nedavno već poslano
    end if;

    select array_agg(distinct a.worker_id) into v_ids
      from public.applications a
     where a.job_id = p_job and a.status in ('pending', 'accepted')
       and not public.is_blocked_between(a.worker_id, v_owner);

    if v_ids is not null then
        perform public.send_push(v_ids, 'Oglas je izmijenjen',
            'Poslodavac je izmijenio oglas „' || v_title || '". Provjerite uvjete.',
            jsonb_build_object('type', 'job_edited', 'job_id', p_job));
    end if;
end;
$$;
revoke execute on function public.notify_job_edited(uuid) from public, anon;
grant execute on function public.notify_job_edited(uuid) to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 23 - PROMJENA ROKA ZA PRIJAVE KOD UREĐIVANJA (v2.47.1)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (nakon 22). NE briše podatke.
--  * poslodavac smije promijeniti rok za prijave svog AKTIVNOG oglasa
--  * rok: u budućnosti, najkasnije u trenutku polaska, najviše 200 dana unaprijed
--  * produljenjem isteklog roka oglas se ponovno pojavljuje posadi
-- =====================================================================

create or replace function public.set_job_deadline(p_job uuid, p_expires timestamptz)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
    v_owner  uuid;
    v_status text;
    v_start  timestamptz;
    v_exp    timestamptz := p_expires;
begin
    select c.owner_id, j.status, j.start_at into v_owner, v_status, v_start
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_owner is null or v_owner <> auth.uid() then
        raise exception 'Nije vaš oglas.';
    end if;
    if v_status <> 'active' then
        raise exception 'Rok se može mijenjati samo na aktivnom oglasu.';
    end if;
    if v_exp > v_start then
        v_exp := v_start;                       -- nikad nakon polaska
    end if;
    if v_exp <= now() then
        raise exception 'Rok za prijave mora biti u budućnosti.';
    end if;
    if v_exp > now() + interval '200 days' then
        raise exception 'Rok za prijave može biti najviše 6 mjeseci.';
    end if;
    update public.jobs set expires_at = v_exp where id = p_job;
    return v_exp;
end;
$$;
revoke execute on function public.set_job_deadline(uuid, timestamptz) from public, anon;
grant execute on function public.set_job_deadline(uuid, timestamptz) to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 24 - GUMB "PREVEDI" (DeepL) (v2.48)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--  * translations: zapamćeni prijevodi (isti tekst se ne prevodi i ne plaća dvaput)
--  * translate_log: koliko je znakova tko preveo (dnevno ograničenje)
--  * obje tablice čita i piše SAMO funkcija "prevedi" (service role); aplikacija nema pristup
--  * čišćenje: prijevodi stariji od 180 dana, zapisnik stariji od 7 dana (svaku noć u 03:10)
-- =====================================================================

create table if not exists public.translations (
    hash        text primary key,              -- sha256(cilj + tekst)
    target      text not null,                 -- 'HR' | 'EN'
    source_lang text,                          -- jezik izvornika koji je DeepL prepoznao
    text_out    text not null,
    created_at  timestamptz not null default now()
);
alter table public.translations enable row level security;
revoke all on public.translations from anon, authenticated;

create table if not exists public.translate_log (
    id         bigserial primary key,
    user_id    uuid not null,
    chars      int not null,
    created_at timestamptz not null default now()
);
create index if not exists translate_log_user_idx on public.translate_log (user_id, created_at);
alter table public.translate_log enable row level security;
revoke all on public.translate_log from anon, authenticated;

create or replace function public.cleanup_translations()
returns void
language sql security definer set search_path = public
as $$
    delete from public.translations where created_at < now() - interval '180 days';
    delete from public.translate_log where created_at < now() - interval '7 days';
$$;
revoke execute on function public.cleanup_translations() from public, anon, authenticated;

do $$
begin
    begin
        perform cron.unschedule('nautistaff-ciscenje-prijevoda');
    exception when others then null;
    end;
    perform cron.schedule('nautistaff-ciscenje-prijevoda', '10 3 * * *', 'select public.cleanup_translations()');
end $$;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 25 - ADMIN ŠALJE OBAVIJEST KORISNIKU (v2.49)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--  * samo administrator; push na mobitel + zapis u zvonce (send_push već radi oboje)
--  * naslov do 80, poruka do 500 znakova
-- =====================================================================

create or replace function public.admin_send_notice(p_user uuid, p_title text, p_body text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Samo administrator.';
    end if;
    if not exists (select 1 from public.profiles where id = p_user) then
        raise exception 'Korisnik ne postoji.';
    end if;
    if length(trim(coalesce(p_title, ''))) < 2 or length(trim(coalesce(p_body, ''))) < 2 then
        raise exception 'Upišite naslov i poruku.';
    end if;
    perform public.send_push(array[p_user], left(trim(p_title), 80), left(trim(p_body), 500),
        jsonb_build_object('type', 'admin_notice'));
end;
$$;
revoke execute on function public.admin_send_notice(uuid, text, text) from public, anon;
grant execute on function public.admin_send_notice(uuid, text, text) to authenticated;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 26 - OBAVIJESTI NA JEZIKU KORISNIKA, BEZ EMOJIJA (v2.51, faza D)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (NAKON Appleova odobrenja). NE briše podatke.
--  * send_push(..., naslov_en, tekst_en): korisnici s profiles.language = 'en' dobivaju
--    engleski tekst (push i zvonce), ostali hrvatski
--  * iz naslova i teksta obavijesti uklanjaju se emojiji (⚡ 🎉 🔔 ⚠️ 🔄 ⛔ 📅 …)
--  * stari poziv send_push(4 argumenta) i dalje radi (samo hrvatski, bez emojija)
--  * profiles.language: aplikacija od v2.51 sama sprema odabrani jezik
-- =====================================================================

-- uklanjanje emojija i suvišnih razmaka
create or replace function public.strip_emoji(p text)
returns text
language sql immutable
as $$
    select nullif(btrim(regexp_replace(
        regexp_replace(coalesce(p, ''), '[\U0001F000-\U0001FFFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u20E3]', '', 'g'),
        '\s{2,}', ' ', 'g')), '');
$$;

create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb,
                                            p_title_en text, p_body_en text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_lang  text;
    v_ids   uuid[];
    v_title text;
    v_body  text;
    v_batch jsonb;
begin
    foreach v_lang in array array['hr', 'en'] loop
        select array_agg(distinct p.id) into v_ids
          from public.profiles p
         where p.id = any(p_users)
           and coalesce(p.language, 'hr') = v_lang;
        continue when v_ids is null;

        if v_lang = 'en' then
            v_title := coalesce(public.strip_emoji(p_title_en), public.strip_emoji(p_title), '');
            v_body  := coalesce(public.strip_emoji(p_body_en),  public.strip_emoji(p_body),  '');
        else
            v_title := coalesce(public.strip_emoji(p_title), '');
            v_body  := coalesce(public.strip_emoji(p_body),  '');
        end if;

        -- zvonce (popis obavijesti u aplikaciji)
        begin
            insert into public.notifications (user_id, title, body, data)
            select u, v_title, v_body, coalesce(p_data, '{}'::jsonb) from unnest(v_ids) u;
        exception when others then
            raise warning 'Obavijest nije spremljena: %', sqlerrm;
        end;

        -- push na mobitele (po 100)
        for v_batch in
            select jsonb_agg(jsonb_build_object(
                       'to', t.token, 'title', v_title, 'body', v_body, 'data', coalesce(p_data, '{}'::jsonb),
                       'sound', 'default', 'priority', 'high', 'channelId', 'default'))
              from (select token, (row_number() over (order by token) - 1) / 100 as grp
                      from public.push_tokens
                     where user_id = any(v_ids)) t
             group by t.grp
        loop
            perform net.http_post(
                url     := 'https://exp.host/--/api/v2/push/send',
                body    := v_batch,
                headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
            );
        end loop;
    end loop;
exception when others then
    raise warning 'Push obavijest nije poslana: %', sqlerrm;
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb, text, text) from public, anon, authenticated;

-- stari poziv (4 argumenta): isto, bez engleskog teksta
create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}')
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
    perform public.send_push(p_users, p_title, p_body, coalesce(p_data, '{}'::jsonb), null::text, null::text);
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;

-- korisnik sam postavlja svoj jezik (za obavijesti)
create or replace function public.set_my_language(p_lang text)
returns void
language sql security definer set search_path = public
as $$
    update public.profiles set language = p_lang
     where id = auth.uid() and p_lang in ('hr', 'en') and language is distinct from p_lang;
$$;
revoke execute on function public.set_my_language(text) from public, anon;
grant execute on function public.set_my_language(text) to authenticated;

-- postojeće obavijesti u zvoncu: ukloni emojije iz naslova
update public.notifications set title = coalesce(public.strip_emoji(title), title)
 where title ~ '[\U0001F000-\U0001FFFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]';

-- funkcije koje šalju obavijesti: dodan engleski tekst
create or replace function public.notify_new_job()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_users   uuid[];
    v_company text;
    v_owner   uuid;
begin
    select name, owner_id into v_company, v_owner from public.companies where id = new.company_id;

    select array_agg(w.user_id) into v_users
      from public.worker_profiles w
      join public.profiles p on p.id = w.user_id
     where p.role = 'worker'
       and w.available
       and (cardinality(w.categories) = 0 or new.category = any(w.categories))
       and (w.lat is null or new.lat is null
            or public.distance_km(w.lat, w.lng, new.lat, new.lng) <= 30)
       -- ne šaljemo obavijest onima koji su u tom terminu već zauzeti
       and public.booking_conflict(w.user_id, new.start_at, new.end_at, new.id) is null
       and not public.is_blocked_between(w.user_id, v_owner);

    if v_users is not null then
        perform public.send_push(
            v_users,
            case when new.is_live then '⚡ Hitna ponuda: ' else 'Nova ponuda: ' end || new.title,
            new.location_name || ' · ' || round(new.pay_amount)::text || ' € · ' || coalesce(v_company, ''),
            jsonb_build_object('type', 'job', 'job_id', new.id),
            case when new.is_live then 'Urgent job: ' else 'New job: ' end || new.title,
            null);
    end if;
    return null;
end;
$$;

create or replace function public.notify_application()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_title   text;
    v_owner   uuid;
    v_company text;
    v_worker  text;
begin
    select j.title, c.owner_id, c.name into v_title, v_owner, v_company
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = new.job_id;

    if tg_op = 'INSERT' or (new.status = 'pending' and old.status <> 'pending') then
        select full_name into v_worker from public.profiles where id = new.worker_id;
        perform public.send_push(
            array[v_owner], '🔔 Novi kandidat: ' || coalesce(nullif(v_worker, ''), 'kandidat'),
            'Prijava za: ' || v_title || '. Otvorite aplikaciju i odgovorite.',
            jsonb_build_object('type', 'application', 'job_id', new.job_id),
            'New candidate: ' || coalesce(nullif(v_worker, ''), 'candidate'),
            'Application for: ' || v_title || '. Open the app to respond.');
    elsif new.status = 'accepted' and old.status <> 'accepted' then
        perform public.send_push(
            array[new.worker_id], '🎉 Prihvaćeni ste!',
            v_company || ' vas je odabrao za: ' || v_title || '. Otvorite aplikaciju za kontakt.',
            jsonb_build_object('type', 'accepted', 'job_id', new.job_id),
            'You have been accepted!',
            v_company || ' selected you for: ' || v_title || '. Open the app for contact details.');
    elsif new.status = 'rejected' and old.status <> 'rejected' then
        perform public.send_push(
            array[new.worker_id], 'Odgovor na prijavu',
            v_company || ' je odabrao drugog kandidata za: ' || v_title,
            jsonb_build_object('type', 'rejected', 'job_id', new.job_id),
            'Application update',
            v_company || ' selected another candidate for: ' || v_title);
    elsif new.status = 'closed' and old.status <> 'closed' then
        perform public.send_push(
            array[new.worker_id], 'Oglas je popunjen',
            v_title || ' (' || v_company || ') više nije dostupan. Hvala na prijavi, nove ponude stižu uskoro!',
            jsonb_build_object('type', 'closed', 'job_id', new.job_id),
            'Position filled',
            v_title || ' (' || v_company || ') is no longer available. Thank you for applying – new offers are coming soon!');
    end if;
    return null;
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
        jsonb_build_object('type', 'quit', 'job_id', v_job.id),
        'Candidate withdrew',
        coalesce(nullif(v_worker, ''), 'Candidate') || ' withdrew from: ' || v_job.title
            || case when v_reopened then '. The job is active again.' else '.' end);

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
                jsonb_build_object('type', 'reopened', 'job_id', v_job.id),
                'A spot has opened again',
                v_job.title || ' – the job is active again. Apply again if you are still available.');
        end if;
    end if;
end;
$$;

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
                jsonb_build_object('type', 'doc_expired', 'certificate_id', r.id),
                'Document has expired',
                r.type || ' is no longer valid. Upload a new document in the app.');
            update public.certificates set reminded_expired_at = now(), reminded_30_at = coalesce(reminded_30_at, now()),
                   reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 0 and 30 and r.reminded_30_at is null then
            perform public.send_push(array[r.user_id], '⚠️ Dokument uskoro istječe',
                r.type || ' istječe za ' || v_d || ' dana. Na vrijeme ga obnovite.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id),
                'Document expires soon',
                r.type || ' expires in ' || v_d || ' days. Renew it in time.');
            update public.certificates set reminded_30_at = now(), reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 31 and 60 and r.reminded_60_at is null then
            perform public.send_push(array[r.user_id], '📅 Podsjetnik: dokument istječe',
                r.type || ' istječe za ' || v_d || ' dana.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id),
                'Reminder: document expires',
                r.type || ' expires in ' || v_d || ' days.');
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

create or replace function public.submit_rating(p_application uuid, p_stars int, p_tags text[], p_comment text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
    v record;
    v_dir text;
    v_ratee uuid;
    v_other uuid;
    v_opens timestamptz;
    v_both boolean;
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    if p_stars is null or p_stars < 1 or p_stars > 5 then raise exception 'Odaberite od 1 do 5 zvjezdica.'; end if;
    if length(coalesce(p_comment, '')) > 300 then raise exception 'Komentar može imati najviše 300 znakova.'; end if;

    select a.id, a.worker_id, a.status, j.id as job_id, j.title, j.start_at, j.end_at,
           c.id as company_id, c.owner_id, c.name as company_name, p.full_name as worker_name
      into v
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      join public.profiles p on p.id = a.worker_id
     where a.id = p_application;
    if not found then raise exception 'Suradnja nije pronađena.'; end if;
    if v.status <> 'accepted' then raise exception 'Ocjenjuje se samo prihvaćena suradnja.'; end if;

    v_opens := public.rating_opens_at(v.start_at, v.end_at);
    if v_opens > now() then raise exception 'Suradnju možete ocijeniti nakon završetka posla.'; end if;
    if v_opens < now() - interval '60 days' then raise exception 'Rok za ocjenu (60 dana) je istekao.'; end if;

    if auth.uid() = v.worker_id then
        v_dir := 'worker_to_company'; v_ratee := v.owner_id; v_other := v.owner_id;
    elsif auth.uid() = v.owner_id then
        v_dir := 'company_to_worker'; v_ratee := v.worker_id; v_other := v.worker_id;
    else
        raise exception 'Ne možete ocijeniti ovu suradnju.';
    end if;

    if exists (select 1 from public.ratings where application_id = p_application and direction = v_dir) then
        raise exception 'Ovu suradnju ste već ocijenili.';
    end if;

    insert into public.ratings (application_id, job_id, company_id, rater_id, ratee_id, direction, stars, tags, comment)
    values (p_application, v.job_id, v.company_id, auth.uid(), v_ratee, v_dir, p_stars,
            coalesce((select array_agg(left(t, 40)) from unnest(coalesce(p_tags, '{}')) t where length(trim(t)) > 0), '{}'),
            trim(coalesce(p_comment, '')));

    -- obje strane ocijenile -> otkrij obje ocjene
    v_both := exists (select 1 from public.ratings where application_id = p_application and direction <> v_dir);
    if v_both then
        update public.ratings set revealed_at = now() where application_id = p_application and revealed_at is null;
        perform public.refresh_ratings(v.worker_id);
        perform public.refresh_ratings(v.owner_id);
    else
        -- javi drugoj strani da i ona ocijeni
        perform public.send_push(array[v_other],
            'Ocijenjeni ste',
            case when v_dir = 'worker_to_company'
                 then v.worker_name || ' je ocijenio/la suradnju. Ocijenite i vi da obje ocjene postanu vidljive.'
                 else v.company_name || ' je ocijenio suradnju. Ocijenite i vi da obje ocjene postanu vidljive.' end,
            jsonb_build_object('type', 'rating', 'application_id', p_application),
            'You have been rated',
            case when v_dir = 'worker_to_company'
                 then v.worker_name || ' rated your cooperation. Rate them too so both ratings become visible.'
                 else v.company_name || ' rated your cooperation. Rate them too so both ratings become visible.' end);
    end if;
    return 'ok';
end;
$$;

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
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id),
                'Rate the cooperation',
                'How was it at ' || rec.company_name || '? Your rating helps other crew.');
        end if;
        if not rec.owner_done then
            perform public.send_push(array[rec.owner_id], 'Ocijenite suradnju',
                'Kako je bilo raditi s ' || coalesce(nullif(rec.worker_name, ''), 'posadom') || '? Ocjena pomaže drugim poslodavcima.',
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id),
                'Rate the cooperation',
                'How was it working with ' || coalesce(nullif(rec.worker_name, ''), 'the crew') || '? Your rating helps other employers.');
        end if;
        update public.applications set rating_notified_at = now() where id = rec.id;
    end loop;
end;
$$;

create or replace function public.admin_delete_job(p_job uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_ratees uuid[];
    u        uuid;
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    select j.title, c.owner_id into v_title, v_owner
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_title is null then raise exception 'Oglas nije pronađen.'; end if;

    -- kome treba preračunati prosjek ocjena (ocjene se brišu zajedno s prijavama)
    select array_agg(distinct r.ratee_id) into v_ratees
      from public.ratings r
      join public.applications a on a.id = r.application_id
     where a.job_id = p_job;

    delete from public.jobs where id = p_job;   -- prijave i ocjene: on delete cascade

    if v_ratees is not null then
        foreach u in array v_ratees loop
            perform public.refresh_ratings(u);
        end loop;
    end if;

    insert into public.admin_audit (admin_id, admin_email, action, target_id, target_email, reason)
    select auth.uid(),
           coalesce((select email from auth.users where id = auth.uid()), ''),
           'delete_job', v_owner,
           coalesce((select email from auth.users where id = v_owner), ''),
           left('Oglas: ' || v_title || case when coalesce(p_reason, '') <> '' then ' · ' || p_reason else '' end, 300);

    if v_owner is not null then
        perform public.send_push(array[v_owner], 'Oglas je uklonjen',
            'Administrator je uklonio oglas „' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end,
            jsonb_build_object('type', 'job_removed'),
            'Job removed',
            'An administrator removed the job "' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end);
    end if;
end;
$$;

create or replace function public.notify_job_edited(p_job uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_last   timestamptz;
    v_ids    uuid[];
begin
    select j.title, c.owner_id, j.edited_at into v_title, v_owner, v_last
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_owner is null or v_owner <> auth.uid() then
        raise exception 'Nije vaš oglas.';
    end if;

    update public.jobs set edited_at = now() where id = p_job;

    if v_last is not null and v_last > now() - interval '10 minutes' then
        return;   -- nedavno već poslano
    end if;

    select array_agg(distinct a.worker_id) into v_ids
      from public.applications a
     where a.job_id = p_job and a.status in ('pending', 'accepted')
       and not public.is_blocked_between(a.worker_id, v_owner);

    if v_ids is not null then
        perform public.send_push(v_ids, 'Oglas je izmijenjen',
            'Poslodavac je izmijenio oglas „' || v_title || '". Provjerite uvjete.',
            jsonb_build_object('type', 'job_edited', 'job_id', p_job),
            'Job updated',
            'The employer updated the job "' || v_title || '". Please check the details.');
    end if;
end;
$$;


-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 27 - ZVONCE NA OBA JEZIKA + PRIJEVOD ADMIN PORUKA (v2.53)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (nakon 26). NE briše podatke.
--  * notifications.title_en / body_en: svaka nova obavijest se sprema na hrvatskom i engleskom,
--    pa se popis pod zvoncem prebaci kad korisnik promijeni jezik aplikacije
--    (push na mobitel i dalje ide na jeziku odabranom u trenutku slanja)
--  * admin_send_notice i admin_delete_job primaju i engleski tekst (aplikacija ga
--    pripremi preko DeepL-a, admin ga vidi i može ispraviti prije slanja)
-- =====================================================================

alter table public.notifications add column if not exists title_en text;
alter table public.notifications add column if not exists body_en  text;

create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb,
                                            p_title_en text, p_body_en text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_hr_t  text := coalesce(public.strip_emoji(p_title), '');
    v_hr_b  text := coalesce(public.strip_emoji(p_body), '');
    v_en_t  text := public.strip_emoji(p_title_en);
    v_en_b  text := public.strip_emoji(p_body_en);
    v_lang  text;
    v_ids   uuid[];
    v_title text;
    v_body  text;
    v_batch jsonb;
begin
    -- zvonce: oba jezika (aplikacija prikazuje prema trenutnom jeziku)
    begin
        insert into public.notifications (user_id, title, body, title_en, body_en, data)
        select p.id, v_hr_t, v_hr_b, v_en_t, v_en_b, coalesce(p_data, '{}'::jsonb)
          from public.profiles p
         where p.id = any(p_users);
    exception when others then
        raise warning 'Obavijest nije spremljena: %', sqlerrm;
    end;

    -- push na mobitele: na jeziku korisnika (po 100)
    foreach v_lang in array array['hr', 'en'] loop
        select array_agg(distinct p.id) into v_ids
          from public.profiles p
         where p.id = any(p_users)
           and coalesce(p.language, 'hr') = v_lang;
        continue when v_ids is null;

        if v_lang = 'en' then
            v_title := coalesce(v_en_t, v_hr_t);
            v_body  := coalesce(v_en_b, v_hr_b);
        else
            v_title := v_hr_t;
            v_body  := v_hr_b;
        end if;

        for v_batch in
            select jsonb_agg(jsonb_build_object(
                       'to', t.token, 'title', v_title, 'body', v_body, 'data', coalesce(p_data, '{}'::jsonb),
                       'sound', 'default', 'priority', 'high', 'channelId', 'default'))
              from (select token, (row_number() over (order by token) - 1) / 100 as grp
                      from public.push_tokens
                     where user_id = any(v_ids)) t
             group by t.grp
        loop
            perform net.http_post(
                url     := 'https://exp.host/--/api/v2/push/send',
                body    := v_batch,
                headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
            );
        end loop;
    end loop;
exception when others then
    raise warning 'Push obavijest nije poslana: %', sqlerrm;
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb, text, text) from public, anon, authenticated;

-- admin -> obavijest korisniku, s engleskim prijevodom
drop function if exists public.admin_send_notice(uuid, text, text);
create or replace function public.admin_send_notice(p_user uuid, p_title text, p_body text,
                                                    p_title_en text default null, p_body_en text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Samo administrator.';
    end if;
    if not exists (select 1 from public.profiles where id = p_user) then
        raise exception 'Korisnik ne postoji.';
    end if;
    if length(trim(coalesce(p_title, ''))) < 2 or length(trim(coalesce(p_body, ''))) < 2 then
        raise exception 'Upišite naslov i poruku.';
    end if;
    perform public.send_push(array[p_user], left(trim(p_title), 80), left(trim(p_body), 500),
        jsonb_build_object('type', 'admin_notice'),
        left(nullif(trim(coalesce(p_title_en, '')), ''), 80), left(nullif(trim(coalesce(p_body_en, '')), ''), 500));
end;
$$;
revoke execute on function public.admin_send_notice(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_send_notice(uuid, text, text, text, text) to authenticated;

-- admin -> brisanje oglasa, razlog i na engleskom
drop function if exists public.admin_delete_job(uuid, text);
create or replace function public.admin_delete_job(p_job uuid, p_reason text default '', p_reason_en text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_ratees uuid[];
    u        uuid;
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    select j.title, c.owner_id into v_title, v_owner
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_title is null then raise exception 'Oglas nije pronađen.'; end if;

    -- kome treba preračunati prosjek ocjena (ocjene se brišu zajedno s prijavama)
    select array_agg(distinct r.ratee_id) into v_ratees
      from public.ratings r
      join public.applications a on a.id = r.application_id
     where a.job_id = p_job;

    delete from public.jobs where id = p_job;   -- prijave i ocjene: on delete cascade

    if v_ratees is not null then
        foreach u in array v_ratees loop
            perform public.refresh_ratings(u);
        end loop;
    end if;

    insert into public.admin_audit (admin_id, admin_email, action, target_id, target_email, reason)
    select auth.uid(),
           coalesce((select email from auth.users where id = auth.uid()), ''),
           'delete_job', v_owner,
           coalesce((select email from auth.users where id = v_owner), ''),
           left('Oglas: ' || v_title || case when coalesce(p_reason, '') <> '' then ' · ' || p_reason else '' end, 300);

    if v_owner is not null then
        perform public.send_push(array[v_owner], 'Oglas je uklonjen',
            'Administrator je uklonio oglas „' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end,
            jsonb_build_object('type', 'job_removed'),
            'Job removed',
            'An administrator removed the job "' || v_title || '"'
            || case when coalesce(p_reason_en, p_reason, '') <> '' then ': ' || coalesce(nullif(btrim(p_reason_en), ''), p_reason) else '.' end);
    end if;
end;
$$;
revoke execute on function public.admin_delete_job(uuid, text, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text, text) to authenticated;
