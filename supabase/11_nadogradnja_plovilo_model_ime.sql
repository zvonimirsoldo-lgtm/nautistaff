-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 11 (v2.20) - PLOVILO: KATEGORIJA, MODEL, IME
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
-- Može se pokrenuti i više puta bez štete.
--
--  * plovilo ima odvojeno: kategoriju (vessel_type), MODEL (obavezno, npr.
--    "Lagoon 42") i IME (neobavezno, npr. "Bella"). Prikaz: "Lagoon 42 · Bella"
--  * dosadašnji "naziv" prelazi u MODEL (poslodavac ga može doraditi)
--  * nova kategorija: Gliser (speedboat)
--  * kad se plovilu promijeni model, ime ili kategorija, promjena se automatski
--    prenosi na sve oglase vezane uz to plovilo (uvjeti u oglasu ostaju kakvi su bili)
-- =====================================================================


-- 1. MODEL i IME
alter table public.vessels add column if not exists model text not null default '';
alter table public.vessels drop constraint if exists vessels_name_check;

-- dosadašnji naziv -> model (samo jednom: dok model nije upisan)
update public.vessels set model = name, name = '' where model = '' and name <> '';

alter table public.vessels drop constraint if exists vessels_model_check;
alter table public.vessels add constraint vessels_model_check check (length(model) between 1 and 60);
alter table public.vessels add constraint vessels_name_check check (length(name) <= 60);
alter table public.vessels alter column name set default '';


-- 2. NOVA KATEGORIJA: GLISER
alter table public.vessels drop constraint if exists vessels_vessel_type_check;
alter table public.vessels add constraint vessels_vessel_type_check
    check (vessel_type in ('sailboat','catamaran','motor_yacht','speedboat','gulet','mini_cruiser','rib','other'));
alter table public.jobs drop constraint if exists jobs_vessel_type_check;
alter table public.jobs add constraint jobs_vessel_type_check
    check (vessel_type is null or vessel_type in ('sailboat','catamaran','motor_yacht','speedboat','gulet','mini_cruiser','rib','other'));


-- 3. PRIKAZ "Model · Ime"
create or replace function public.vessel_display(p_model text, p_name text)
returns text
language sql immutable
as $$
    select left(case when coalesce(trim(p_name), '') = '' then coalesce(trim(p_model), '')
                     else trim(p_model) || ' · ' || trim(p_name) end, 80);
$$;


-- 4. PROMJENA PLOVILA -> OGLASI VEZANI UZ NJEGA
create or replace function public.sync_vessel_to_jobs()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if new.model is distinct from old.model or new.name is distinct from old.name
       or new.vessel_type is distinct from old.vessel_type then
        update public.jobs
           set vessel = public.vessel_display(new.model, new.name),
               vessel_type = new.vessel_type
         where vessel_id = new.id;
    end if;
    return new;
end;
$$;

drop trigger if exists vessels_sync_jobs on public.vessels;
create trigger vessels_sync_jobs after update on public.vessels
    for each row execute function public.sync_vessel_to_jobs();

revoke execute on function public.sync_vessel_to_jobs() from public, anon, authenticated;


-- 5. JEDNOM: postojeći oglasi dobivaju trenutni naziv svog plovila
update public.jobs j
   set vessel = public.vessel_display(v.model, v.name),
       vessel_type = v.vessel_type
  from public.vessels v
 where j.vessel_id = v.id
   and (j.vessel is distinct from public.vessel_display(v.model, v.name) or j.vessel_type is distinct from v.vessel_type);


-- provjera
select model, name, public.vessel_display(model, name) as prikaz, vessel_type from public.vessels order by model;
