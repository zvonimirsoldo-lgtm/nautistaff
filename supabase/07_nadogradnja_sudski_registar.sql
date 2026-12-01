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

-- serverske funkcije (edge function) rade kao service_role: i njima treba dati pristup tablicama
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
