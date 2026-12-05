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
