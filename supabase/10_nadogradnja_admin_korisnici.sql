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
