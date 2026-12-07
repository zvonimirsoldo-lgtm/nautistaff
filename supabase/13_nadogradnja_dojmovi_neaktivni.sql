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
