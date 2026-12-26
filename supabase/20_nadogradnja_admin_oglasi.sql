-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 20 (v2.45) - ADMIN: SVI OGLASI I BRISANJE
--   1) admin_list_jobs(): administrator vidi sve oglase (svi statusi)
--   2) admin_delete_job(): administrator briše oglas. S njim se brišu prijave
--      i ocjene te suradnje; prosjek ocjena se preračuna. Poslodavac dobiva
--      obavijest, a radnja se bilježi u administratorski zapisnik.
-- NE briše podatke sama po sebi. Može se pokrenuti više puta.
-- =====================================================================

alter table public.admin_audit drop constraint if exists admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
    check (action in ('block', 'unblock', 'delete', 'verify_company', 'unverify_company', 'auto_delete_inactive',
                      'hide_rating', 'show_rating', 'remove_photo', 'delete_job'));

drop function if exists public.admin_list_jobs(text, text);
create function public.admin_list_jobs(p_status text default null, p_search text default null)
returns table (
    id uuid, title text, category text, location_name text, status text,
    start_at timestamptz, end_at timestamptz, expires_at timestamptz, created_at timestamptz,
    spots int, filled int, pay_amount numeric, pay_unit text,
    company_id uuid, company_name text, company_verified boolean, owner_id uuid,
    applications int, ratings int, reports int
)
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    return query
    select j.id, j.title, j.category, j.location_name, j.status,
           j.start_at, j.end_at, j.expires_at, j.created_at,
           j.spots, j.filled, j.pay_amount, j.pay_unit,
           c.id, c.name, c.verified, c.owner_id,
           (select count(*)::int from public.applications a where a.job_id = j.id),
           (select count(*)::int from public.ratings r where r.job_id = j.id),
           (select count(*)::int from public.reports rp where rp.job_id = j.id and rp.status = 'open')
      from public.jobs j
      join public.companies c on c.id = j.company_id
     where (p_status is null or p_status = '' or j.status = p_status)
       and (p_search is null or p_search = ''
            or j.title ilike '%' || p_search || '%'
            or c.name ilike '%' || p_search || '%'
            or j.location_name ilike '%' || p_search || '%')
     order by j.created_at desc
     limit 500;
end;
$$;
revoke execute on function public.admin_list_jobs(text, text) from public, anon;
grant execute on function public.admin_list_jobs(text, text) to authenticated;

create or replace function public.admin_delete_job(p_job uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_ratees uuid[];
    u        uuid;
begin
    if not public.is_admin() then raise exception 'Samo administrator.'; end if;
    select j.title, c.owner_id into v_title, v_owner
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_title is null then raise exception 'Oglas nije pronađen.'; end if;

    -- kome treba preračunati prosjek ocjena (ocjene se brišu zajedno s prijavama)
    select array_agg(distinct r.ratee_id) into v_ratees
      from public.ratings r
      join public.applications a on a.id = r.application_id
     where a.job_id = p_job;

    delete from public.jobs where id = p_job;   -- prijave i ocjene: on delete cascade

    if v_ratees is not null then
        foreach u in array v_ratees loop
            perform public.refresh_ratings(u);
        end loop;
    end if;

    insert into public.admin_audit (admin_id, admin_email, action, target_id, target_email, reason)
    select auth.uid(),
           coalesce((select email from auth.users where id = auth.uid()), ''),
           'delete_job', v_owner,
           coalesce((select email from auth.users where id = v_owner), ''),
           left('Oglas: ' || v_title || case when coalesce(p_reason, '') <> '' then ' · ' || p_reason else '' end, 300);

    if v_owner is not null then
        perform public.send_push(array[v_owner], 'Oglas je uklonjen',
            'Administrator je uklonio oglas „' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end,
            jsonb_build_object('type', 'job_removed'));
    end if;
end;
$$;
revoke execute on function public.admin_delete_job(uuid, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text) to authenticated;
