-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 23 - PROMJENA ROKA ZA PRIJAVE KOD UREĐIVANJA (v2.47.1)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (nakon 22). NE briše podatke.
--  * poslodavac smije promijeniti rok za prijave svog AKTIVNOG oglasa
--  * rok: u budućnosti, najkasnije u trenutku polaska, najviše 200 dana unaprijed
--  * produljenjem isteklog roka oglas se ponovno pojavljuje posadi
-- =====================================================================

create or replace function public.set_job_deadline(p_job uuid, p_expires timestamptz)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
    v_owner  uuid;
    v_status text;
    v_start  timestamptz;
    v_exp    timestamptz := p_expires;
begin
    select c.owner_id, j.status, j.start_at into v_owner, v_status, v_start
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_owner is null or v_owner <> auth.uid() then
        raise exception 'Nije vaš oglas.';
    end if;
    if v_status <> 'active' then
        raise exception 'Rok se može mijenjati samo na aktivnom oglasu.';
    end if;
    if v_exp > v_start then
        v_exp := v_start;                       -- nikad nakon polaska
    end if;
    if v_exp <= now() then
        raise exception 'Rok za prijave mora biti u budućnosti.';
    end if;
    if v_exp > now() + interval '200 days' then
        raise exception 'Rok za prijave može biti najviše 6 mjeseci.';
    end if;
    update public.jobs set expires_at = v_exp where id = p_job;
    return v_exp;
end;
$$;
revoke execute on function public.set_job_deadline(uuid, timestamptz) from public, anon;
grant execute on function public.set_job_deadline(uuid, timestamptz) to authenticated;
