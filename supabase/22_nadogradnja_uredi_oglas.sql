-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 22 - UREĐIVANJE OBJAVLJENOG OGLASA (v2.47)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--
--  * poslodavac smije urediti AKTIVAN oglas (popunjeni/završeni se ne uređuju)
--  * broj osoba ne može biti manji od broja već prihvaćenih
--  * ako je netko već PRIHVAĆEN, datum i trajanje se ne mogu mijenjati
--    (prihvaćeni je planirao baš taj termin)
--  * novi polazak ne smije biti u prošlosti; rok za prijave nikad nakon polaska
--  * notify_job_edited: prijavljeni (na čekanju i prihvaćeni) dobiju obavijest,
--    najviše jednom u 10 minuta po oglasu (da više spremanja zaredom ne šalje više obavijesti)
-- =====================================================================

alter table public.jobs add column if not exists edited_at timestamptz;

create or replace function public.protect_job_edit()
returns trigger
language plpgsql set search_path = public
as $$
declare
    v_content_changed boolean;
begin
    if public.is_trusted() then
        return new;
    end if;

    v_content_changed :=
           new.title is distinct from old.title
        or new.category is distinct from old.category
        or new.vessel is distinct from old.vessel
        or new.vessel_id is distinct from old.vessel_id
        or new.location_name is distinct from old.location_name
        or new.start_at is distinct from old.start_at
        or new.end_at is distinct from old.end_at
        or new.spots is distinct from old.spots
        or new.pay_amount is distinct from old.pay_amount
        or new.pay_unit is distinct from old.pay_unit
        or new.notes is distinct from old.notes
        or new.contract is distinct from old.contract
        or new.contract_months is distinct from old.contract_months;

    if v_content_changed and old.status <> 'active' then
        raise exception 'Uređivati se može samo aktivan oglas.';
    end if;

    if new.spots < old.filled then
        raise exception 'Broj osoba ne može biti manji od broja već prihvaćenih (%).', old.filled;
    end if;

    if (new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at)
       and exists (select 1 from public.applications a where a.job_id = old.id and a.status = 'accepted') then
        raise exception 'Netko je već prihvaćen za ovaj posao, pa se datum i trajanje ne mogu mijenjati. Za novi termin završite oglas i objavite novi.';
    end if;

    if new.start_at is distinct from old.start_at then
        if new.start_at < now() then
            raise exception 'Polazak je u prošlosti. Odaberite kasnije vrijeme.';
        end if;
        if new.start_at > now() + interval '200 days' then
            raise exception 'Polazak može biti najviše 6 mjeseci unaprijed.';
        end if;
        -- rok za prijave najkasnije u trenutku polaska
        if new.expires_at > new.start_at then
            new.expires_at := new.start_at;
        end if;
    end if;

    return new;
end;
$$;

-- okida se NAKON protect_jobs (abecedno), pa filled/expires_at već imaju stare vrijednosti
drop trigger if exists protect_jobs_edit on public.jobs;
create trigger protect_jobs_edit before update on public.jobs
    for each row execute function public.protect_job_edit();

create or replace function public.notify_job_edited(p_job uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_title  text;
    v_owner  uuid;
    v_last   timestamptz;
    v_ids    uuid[];
begin
    select j.title, c.owner_id, j.edited_at into v_title, v_owner, v_last
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = p_job;
    if v_owner is null or v_owner <> auth.uid() then
        raise exception 'Nije vaš oglas.';
    end if;

    update public.jobs set edited_at = now() where id = p_job;

    if v_last is not null and v_last > now() - interval '10 minutes' then
        return;   -- nedavno već poslano
    end if;

    select array_agg(distinct a.worker_id) into v_ids
      from public.applications a
     where a.job_id = p_job and a.status in ('pending', 'accepted')
       and not public.is_blocked_between(a.worker_id, v_owner);

    if v_ids is not null then
        perform public.send_push(v_ids, 'Oglas je izmijenjen',
            'Poslodavac je izmijenio oglas „' || v_title || '". Provjerite uvjete.',
            jsonb_build_object('type', 'job_edited', 'job_id', p_job));
    end if;
end;
$$;
revoke execute on function public.notify_job_edited(uuid) from public, anon;
grant execute on function public.notify_job_edited(uuid) to authenticated;
