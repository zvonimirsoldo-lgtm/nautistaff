-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 24 - GUMB "PREVEDI" (DeepL) (v2.48)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--  * translations: zapamćeni prijevodi (isti tekst se ne prevodi i ne plaća dvaput)
--  * translate_log: koliko je znakova tko preveo (dnevno ograničenje)
--  * obje tablice čita i piše SAMO funkcija "prevedi" (service role); aplikacija nema pristup
--  * čišćenje: prijevodi stariji od 180 dana, zapisnik stariji od 7 dana (svaku noć u 03:10)
-- =====================================================================

create table if not exists public.translations (
    hash        text primary key,              -- sha256(cilj + tekst)
    target      text not null,                 -- 'HR' | 'EN'
    source_lang text,                          -- jezik izvornika koji je DeepL prepoznao
    text_out    text not null,
    created_at  timestamptz not null default now()
);
alter table public.translations enable row level security;
revoke all on public.translations from anon, authenticated;

create table if not exists public.translate_log (
    id         bigserial primary key,
    user_id    uuid not null,
    chars      int not null,
    created_at timestamptz not null default now()
);
create index if not exists translate_log_user_idx on public.translate_log (user_id, created_at);
alter table public.translate_log enable row level security;
revoke all on public.translate_log from anon, authenticated;

create or replace function public.cleanup_translations()
returns void
language sql security definer set search_path = public
as $$
    delete from public.translations where created_at < now() - interval '180 days';
    delete from public.translate_log where created_at < now() - interval '7 days';
$$;
revoke execute on function public.cleanup_translations() from public, anon, authenticated;

do $$
begin
    begin
        perform cron.unschedule('nautistaff-ciscenje-prijevoda');
    exception when others then null;
    end;
    perform cron.schedule('nautistaff-ciscenje-prijevoda', '10 3 * * *', 'select public.cleanup_translations()');
end $$;
