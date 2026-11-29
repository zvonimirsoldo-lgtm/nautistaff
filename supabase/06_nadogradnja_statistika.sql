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
-- 6. DODJELA PRAVA NA STATISTIKU
-- Zamijenite e-mailove svojim i Leinim (oni kojima se prijavljujete u aplikaciju)
-- i pokrenite ovaj dio. Isti upit kasnije služi za dodavanje ili uklanjanje
-- (za uklanjanje: set can_view_stats = false).
-- =====================================================================
update public.profiles
   set can_view_stats = true
 where id in (select id from auth.users where email in ('zvonimir.soldo@gmail.com', 'lea.gelic@gmail.com'));
