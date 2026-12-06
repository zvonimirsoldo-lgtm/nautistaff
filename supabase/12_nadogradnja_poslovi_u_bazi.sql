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
