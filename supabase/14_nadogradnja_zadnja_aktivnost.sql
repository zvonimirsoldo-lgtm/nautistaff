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
