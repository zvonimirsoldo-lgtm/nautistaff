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
