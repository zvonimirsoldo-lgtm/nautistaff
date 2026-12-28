-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 25 - ADMIN ŠALJE OBAVIJEST KORISNIKU (v2.49)
-- Pokrenuti JEDNOM u Supabase > SQL Editor. NE briše podatke.
--  * samo administrator; push na mobitel + zapis u zvonce (send_push već radi oboje)
--  * naslov do 80, poruka do 500 znakova
-- =====================================================================

create or replace function public.admin_send_notice(p_user uuid, p_title text, p_body text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Samo administrator.';
    end if;
    if not exists (select 1 from public.profiles where id = p_user) then
        raise exception 'Korisnik ne postoji.';
    end if;
    if length(trim(coalesce(p_title, ''))) < 2 or length(trim(coalesce(p_body, ''))) < 2 then
        raise exception 'Upišite naslov i poruku.';
    end if;
    perform public.send_push(array[p_user], left(trim(p_title), 80), left(trim(p_body), 500),
        jsonb_build_object('type', 'admin_notice'));
end;
$$;
revoke execute on function public.admin_send_notice(uuid, text, text) from public, anon;
grant execute on function public.admin_send_notice(uuid, text, text) to authenticated;
