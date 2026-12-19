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
