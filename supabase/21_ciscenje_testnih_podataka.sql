-- =====================================================================
-- NautiStaff Live: 21 - ČIŠĆENJE TESTNIH PODATAKA PRIJE JAVNE OBJAVE
-- !!! NIJE NADOGRADNJA. NE dodaje se u 00. Pokreće se SAMO JEDNOM i samo ako
-- !!! želite krenuti "na čisto". BRISANJE SE NE MOŽE VRATITI.
--
-- BRIŠE:  sve oglase, sve prijave na oglase, sve ocjene, sve obavijesti
--         (zvonce), broj odustajanja posade, prijave sadržaja vezane uz oglase.
-- OSTAJE: korisnički računi, profili posade, tvrtke i verifikacije, flota,
--         kontakti tvrtki, dokumenti i CV, kalendar dostupnosti, blokade,
--         dojmovi (feedback), administratorski zapisnik.
--
-- KAKO:
--   KORAK A – označite i pokrenite samo dio "A) PREGLED" -> vidite koliko će se obrisati.
--   KORAK B – ako je u redu, označite i pokrenite dio "B) BRISANJE".
-- =====================================================================


-- ---------------------------------------------------------------------
-- A) PREGLED (ništa ne briše)
-- ---------------------------------------------------------------------
select 'oglasi'      as sto, count(*) as broj from public.jobs
union all select 'prijave na oglase', count(*) from public.applications
union all select 'ocjene',            count(*) from public.ratings
union all select 'obavijesti (zvonce)', count(*) from public.notifications
union all select 'prijave sadržaja uz oglase', count(*) from public.reports where job_id is not null
union all select 'posada s odustajanjima', count(*) from public.worker_profiles where quit_count > 0;


-- ---------------------------------------------------------------------
-- B) BRISANJE (sve ili ništa – ako nešto zapne, ništa se ne obriše)
-- ---------------------------------------------------------------------
begin;

delete from public.notifications;
delete from public.reports where job_id is not null or rating_id is not null;
delete from public.ratings;
delete from public.applications;
delete from public.jobs;

update public.worker_profiles set quit_count = 0 where quit_count <> 0;

-- prosjek i broj ocjena na nulu (za sve korisnike)
do $$
declare u uuid;
begin
    for u in select id from public.profiles loop
        perform public.refresh_ratings(u);
    end loop;
end $$;

commit;

-- provjera: sve treba biti 0
select 'oglasi' as sto, count(*) as broj from public.jobs
union all select 'prijave na oglase', count(*) from public.applications
union all select 'ocjene', count(*) from public.ratings
union all select 'obavijesti (zvonce)', count(*) from public.notifications;
