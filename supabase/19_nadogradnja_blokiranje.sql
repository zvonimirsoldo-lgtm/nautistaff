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
