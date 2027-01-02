-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 27 - ZVONCE NA OBA JEZIKA + PRIJEVOD ADMIN PORUKA (v2.53)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (nakon 26). NE briše podatke.
--  * notifications.title_en / body_en: svaka nova obavijest se sprema na hrvatskom i engleskom,
--    pa se popis pod zvoncem prebaci kad korisnik promijeni jezik aplikacije
--    (push na mobitel i dalje ide na jeziku odabranom u trenutku slanja)
--  * admin_send_notice i admin_delete_job primaju i engleski tekst (aplikacija ga
--    pripremi preko DeepL-a, admin ga vidi i može ispraviti prije slanja)
-- =====================================================================

alter table public.notifications add column if not exists title_en text;
alter table public.notifications add column if not exists body_en  text;

create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb,
                                            p_title_en text, p_body_en text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_hr_t  text := coalesce(public.strip_emoji(p_title), '');
    v_hr_b  text := coalesce(public.strip_emoji(p_body), '');
    v_en_t  text := public.strip_emoji(p_title_en);
    v_en_b  text := public.strip_emoji(p_body_en);
    v_lang  text;
    v_ids   uuid[];
    v_title text;
    v_body  text;
    v_batch jsonb;
begin
    -- zvonce: oba jezika (aplikacija prikazuje prema trenutnom jeziku)
    begin
        insert into public.notifications (user_id, title, body, title_en, body_en, data)
        select p.id, v_hr_t, v_hr_b, v_en_t, v_en_b, coalesce(p_data, '{}'::jsonb)
          from public.profiles p
         where p.id = any(p_users);
    exception when others then
        raise warning 'Obavijest nije spremljena: %', sqlerrm;
    end;

    -- push na mobitele: na jeziku korisnika (po 100)
    foreach v_lang in array array['hr', 'en'] loop
        select array_agg(distinct p.id) into v_ids
          from public.profiles p
         where p.id = any(p_users)
           and coalesce(p.language, 'hr') = v_lang;
        continue when v_ids is null;

        if v_lang = 'en' then
            v_title := coalesce(v_en_t, v_hr_t);
            v_body  := coalesce(v_en_b, v_hr_b);
        else
            v_title := v_hr_t;
            v_body  := v_hr_b;
        end if;

        for v_batch in
            select jsonb_agg(jsonb_build_object(
                       'to', t.token, 'title', v_title, 'body', v_body, 'data', coalesce(p_data, '{}'::jsonb),
                       'sound', 'default', 'priority', 'high', 'channelId', 'default'))
              from (select token, (row_number() over (order by token) - 1) / 100 as grp
                      from public.push_tokens
                     where user_id = any(v_ids)) t
             group by t.grp
        loop
            perform net.http_post(
                url     := 'https://exp.host/--/api/v2/push/send',
                body    := v_batch,
                headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
            );
        end loop;
    end loop;
exception when others then
    raise warning 'Push obavijest nije poslana: %', sqlerrm;
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb, text, text) from public, anon, authenticated;

-- admin -> obavijest korisniku, s engleskim prijevodom
drop function if exists public.admin_send_notice(uuid, text, text);
create or replace function public.admin_send_notice(p_user uuid, p_title text, p_body text,
                                                    p_title_en text default null, p_body_en text default null)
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
        jsonb_build_object('type', 'admin_notice'),
        left(nullif(trim(coalesce(p_title_en, '')), ''), 80), left(nullif(trim(coalesce(p_body_en, '')), ''), 500));
end;
$$;
revoke execute on function public.admin_send_notice(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_send_notice(uuid, text, text, text, text) to authenticated;

-- admin -> brisanje oglasa, razlog i na engleskom
drop function if exists public.admin_delete_job(uuid, text);
create or replace function public.admin_delete_job(p_job uuid, p_reason text default '', p_reason_en text default null)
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
            jsonb_build_object('type', 'job_removed'),
            'Job removed',
            'An administrator removed the job "' || v_title || '"'
            || case when coalesce(p_reason_en, p_reason, '') <> '' then ': ' || coalesce(nullif(btrim(p_reason_en), ''), p_reason) else '.' end);
    end if;
end;
$$;
revoke execute on function public.admin_delete_job(uuid, text, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text, text) to authenticated;
