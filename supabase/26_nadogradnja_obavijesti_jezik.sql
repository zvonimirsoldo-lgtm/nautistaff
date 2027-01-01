-- =====================================================================
-- NautiStaff Live: NADOGRADNJA 26 - OBAVIJESTI NA JEZIKU KORISNIKA, BEZ EMOJIJA (v2.51, faza D)
-- Pokrenuti JEDNOM u Supabase > SQL Editor (NAKON Appleova odobrenja). NE briše podatke.
--  * send_push(..., naslov_en, tekst_en): korisnici s profiles.language = 'en' dobivaju
--    engleski tekst (push i zvonce), ostali hrvatski
--  * iz naslova i teksta obavijesti uklanjaju se emojiji (⚡ 🎉 🔔 ⚠️ 🔄 ⛔ 📅 …)
--  * stari poziv send_push(4 argumenta) i dalje radi (samo hrvatski, bez emojija)
--  * profiles.language: aplikacija od v2.51 sama sprema odabrani jezik
-- =====================================================================

-- uklanjanje emojija i suvišnih razmaka
create or replace function public.strip_emoji(p text)
returns text
language sql immutable
as $$
    select nullif(btrim(regexp_replace(
        regexp_replace(coalesce(p, ''), '[\U0001F000-\U0001FFFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u20E3]', '', 'g'),
        '\s{2,}', ' ', 'g')), '');
$$;

create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb,
                                            p_title_en text, p_body_en text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
    v_lang  text;
    v_ids   uuid[];
    v_title text;
    v_body  text;
    v_batch jsonb;
begin
    foreach v_lang in array array['hr', 'en'] loop
        select array_agg(distinct p.id) into v_ids
          from public.profiles p
         where p.id = any(p_users)
           and coalesce(p.language, 'hr') = v_lang;
        continue when v_ids is null;

        if v_lang = 'en' then
            v_title := coalesce(public.strip_emoji(p_title_en), public.strip_emoji(p_title), '');
            v_body  := coalesce(public.strip_emoji(p_body_en),  public.strip_emoji(p_body),  '');
        else
            v_title := coalesce(public.strip_emoji(p_title), '');
            v_body  := coalesce(public.strip_emoji(p_body),  '');
        end if;

        -- zvonce (popis obavijesti u aplikaciji)
        begin
            insert into public.notifications (user_id, title, body, data)
            select u, v_title, v_body, coalesce(p_data, '{}'::jsonb) from unnest(v_ids) u;
        exception when others then
            raise warning 'Obavijest nije spremljena: %', sqlerrm;
        end;

        -- push na mobitele (po 100)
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

-- stari poziv (4 argumenta): isto, bez engleskog teksta
create or replace function public.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb default '{}')
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
    perform public.send_push(p_users, p_title, p_body, coalesce(p_data, '{}'::jsonb), null::text, null::text);
end;
$$;
revoke execute on function public.send_push(uuid[], text, text, jsonb) from public, anon, authenticated;

-- korisnik sam postavlja svoj jezik (za obavijesti)
create or replace function public.set_my_language(p_lang text)
returns void
language sql security definer set search_path = public
as $$
    update public.profiles set language = p_lang
     where id = auth.uid() and p_lang in ('hr', 'en') and language is distinct from p_lang;
$$;
revoke execute on function public.set_my_language(text) from public, anon;
grant execute on function public.set_my_language(text) to authenticated;

-- postojeće obavijesti u zvoncu: ukloni emojije iz naslova
update public.notifications set title = coalesce(public.strip_emoji(title), title)
 where title ~ '[\U0001F000-\U0001FFFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]';

-- funkcije koje šalju obavijesti: dodan engleski tekst
create or replace function public.notify_new_job()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_users   uuid[];
    v_company text;
    v_owner   uuid;
begin
    select name, owner_id into v_company, v_owner from public.companies where id = new.company_id;

    select array_agg(w.user_id) into v_users
      from public.worker_profiles w
      join public.profiles p on p.id = w.user_id
     where p.role = 'worker'
       and w.available
       and (cardinality(w.categories) = 0 or new.category = any(w.categories))
       and (w.lat is null or new.lat is null
            or public.distance_km(w.lat, w.lng, new.lat, new.lng) <= 30)
       -- ne šaljemo obavijest onima koji su u tom terminu već zauzeti
       and public.booking_conflict(w.user_id, new.start_at, new.end_at, new.id) is null
       and not public.is_blocked_between(w.user_id, v_owner);

    if v_users is not null then
        perform public.send_push(
            v_users,
            case when new.is_live then '⚡ Hitna ponuda: ' else 'Nova ponuda: ' end || new.title,
            new.location_name || ' · ' || round(new.pay_amount)::text || ' € · ' || coalesce(v_company, ''),
            jsonb_build_object('type', 'job', 'job_id', new.id),
            case when new.is_live then 'Urgent job: ' else 'New job: ' end || new.title,
            null);
    end if;
    return null;
end;
$$;

create or replace function public.notify_application()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    v_title   text;
    v_owner   uuid;
    v_company text;
    v_worker  text;
begin
    select j.title, c.owner_id, c.name into v_title, v_owner, v_company
      from public.jobs j join public.companies c on c.id = j.company_id
     where j.id = new.job_id;

    if tg_op = 'INSERT' or (new.status = 'pending' and old.status <> 'pending') then
        select full_name into v_worker from public.profiles where id = new.worker_id;
        perform public.send_push(
            array[v_owner], '🔔 Novi kandidat: ' || coalesce(nullif(v_worker, ''), 'kandidat'),
            'Prijava za: ' || v_title || '. Otvorite aplikaciju i odgovorite.',
            jsonb_build_object('type', 'application', 'job_id', new.job_id),
            'New candidate: ' || coalesce(nullif(v_worker, ''), 'candidate'),
            'Application for: ' || v_title || '. Open the app to respond.');
    elsif new.status = 'accepted' and old.status <> 'accepted' then
        perform public.send_push(
            array[new.worker_id], '🎉 Prihvaćeni ste!',
            v_company || ' vas je odabrao za: ' || v_title || '. Otvorite aplikaciju za kontakt.',
            jsonb_build_object('type', 'accepted', 'job_id', new.job_id),
            'You have been accepted!',
            v_company || ' selected you for: ' || v_title || '. Open the app for contact details.');
    elsif new.status = 'rejected' and old.status <> 'rejected' then
        perform public.send_push(
            array[new.worker_id], 'Odgovor na prijavu',
            v_company || ' je odabrao drugog kandidata za: ' || v_title,
            jsonb_build_object('type', 'rejected', 'job_id', new.job_id),
            'Application update',
            v_company || ' selected another candidate for: ' || v_title);
    elsif new.status = 'closed' and old.status <> 'closed' then
        perform public.send_push(
            array[new.worker_id], 'Oglas je popunjen',
            v_title || ' (' || v_company || ') više nije dostupan. Hvala na prijavi, nove ponude stižu uskoro!',
            jsonb_build_object('type', 'closed', 'job_id', new.job_id),
            'Position filled',
            v_title || ' (' || v_company || ') is no longer available. Thank you for applying – new offers are coming soon!');
    end if;
    return null;
end;
$$;

create or replace function public.quit_job(p_application_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
    v_app      public.applications;
    v_job      public.jobs;
    v_owner    uuid;
    v_worker   text;
    v_reopened boolean := false;
    v_waiting  uuid[];
begin
    select * into v_app from public.applications
     where id = p_application_id and worker_id = auth.uid()
       for update;
    if not found or v_app.status <> 'accepted' then
        raise exception 'Ovaj posao nije prihvaćen, pa se od njega ne može odustati.';
    end if;

    -- zaključaj oglas (istovremeno prihvaćanje drugog kandidata)
    select * into v_job from public.jobs where id = v_app.job_id for update;

    if v_job.start_at <= now() + interval '48 hours' then
        raise exception 'Do polaska je manje od 48 sati. Odustajanje više nije moguće u aplikaciji – javite se poslodavcu telefonom.';
    end if;

    update public.applications set status = 'quit', decided_at = now() where id = v_app.id;

    perform set_config('app.trusted', 'on', true);

    update public.worker_profiles set quit_count = quit_count + 1 where user_id = v_app.worker_id;

    -- mjesto se oslobađa; popunjeni oglas se vraća u aktivne, a rok za prijave
    -- (ako je već istekao) produljuje se do polaska
    v_reopened := v_job.status = 'filled';
    update public.jobs
       set filled     = greatest(filled - 1, 0),
           status     = case when status = 'filled' then 'active' else status end,
           closed_at  = case when status = 'filled' then null else closed_at end,
           expires_at = case when status = 'filled' and expires_at <= now() then start_at else expires_at end
     where id = v_job.id;

    perform set_config('app.trusted', 'off', true);

    select c.owner_id into v_owner from public.companies c where c.id = v_job.company_id;
    select full_name into v_worker from public.profiles where id = v_app.worker_id;

    perform public.send_push(
        array[v_owner],
        '⚠️ Kandidat je odustao',
        coalesce(nullif(v_worker, ''), 'Kandidat') || ' je odustao od posla: ' || v_job.title
            || case when v_reopened then '. Oglas je ponovno aktivan.' else '.' end,
        jsonb_build_object('type', 'quit', 'job_id', v_job.id),
        'Candidate withdrew',
        coalesce(nullif(v_worker, ''), 'Candidate') || ' withdrew from: ' || v_job.title
            || case when v_reopened then '. The job is active again.' else '.' end);

    -- kandidati koji su čekali kad se oglas popunio mogu se ponovno prijaviti
    if v_reopened then
        select array_agg(worker_id) into v_waiting
          from public.applications
         where job_id = v_job.id and status = 'closed';
        if v_waiting is not null then
            perform public.send_push(
                v_waiting,
                '🔄 Mjesto se ponovno otvorilo',
                v_job.title || ' – oglas je opet aktivan. Prijavite se ponovno ako ste još slobodni.',
                jsonb_build_object('type', 'reopened', 'job_id', v_job.id),
                'A spot has opened again',
                v_job.title || ' – the job is active again. Apply again if you are still available.');
        end if;
    end if;
end;
$$;

create or replace function public.send_document_reminders()
returns void
language plpgsql security definer set search_path = public
as $$
declare
    r    record;
    v_d  int;
begin
    for r in
        select c.id, c.user_id, c.type, c.expires_on,
               c.reminded_60_at, c.reminded_30_at, c.reminded_expired_at
          from public.certificates c
         where c.expires_on is not null
           and c.status <> 'rejected'
           and c.expires_on <= current_date + 60
           and c.expires_on >= current_date - 7      -- stare istekle više ne diramo
    loop
        v_d := r.expires_on - current_date;

        if v_d < 0 and r.reminded_expired_at is null then
            perform public.send_push(array[r.user_id], '⛔ Dokument je istekao',
                r.type || ' više ne vrijedi. Učitajte novi dokument u aplikaciji.',
                jsonb_build_object('type', 'doc_expired', 'certificate_id', r.id),
                'Document has expired',
                r.type || ' is no longer valid. Upload a new document in the app.');
            update public.certificates set reminded_expired_at = now(), reminded_30_at = coalesce(reminded_30_at, now()),
                   reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 0 and 30 and r.reminded_30_at is null then
            perform public.send_push(array[r.user_id], '⚠️ Dokument uskoro istječe',
                r.type || ' istječe za ' || v_d || ' dana. Na vrijeme ga obnovite.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id),
                'Document expires soon',
                r.type || ' expires in ' || v_d || ' days. Renew it in time.');
            update public.certificates set reminded_30_at = now(), reminded_60_at = coalesce(reminded_60_at, now()) where id = r.id;
        elsif v_d between 31 and 60 and r.reminded_60_at is null then
            perform public.send_push(array[r.user_id], '📅 Podsjetnik: dokument istječe',
                r.type || ' istječe za ' || v_d || ' dana.',
                jsonb_build_object('type', 'doc_expiring', 'certificate_id', r.id),
                'Reminder: document expires',
                r.type || ' expires in ' || v_d || ' days.');
            update public.certificates set reminded_60_at = now() where id = r.id;
        end if;
    end loop;

    -- značka VERIFICIRAN se ponovno izračuna za one kojima je dokument upravo istekao
    for r in
        select distinct user_id from public.certificates
         where expires_on between current_date - 2 and current_date - 1
    loop
        perform public.recompute_verified(r.user_id);
    end loop;
end;
$$;

create or replace function public.submit_rating(p_application uuid, p_stars int, p_tags text[], p_comment text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
    v record;
    v_dir text;
    v_ratee uuid;
    v_other uuid;
    v_opens timestamptz;
    v_both boolean;
begin
    if auth.uid() is null then raise exception 'Niste prijavljeni.'; end if;
    if p_stars is null or p_stars < 1 or p_stars > 5 then raise exception 'Odaberite od 1 do 5 zvjezdica.'; end if;
    if length(coalesce(p_comment, '')) > 300 then raise exception 'Komentar može imati najviše 300 znakova.'; end if;

    select a.id, a.worker_id, a.status, j.id as job_id, j.title, j.start_at, j.end_at,
           c.id as company_id, c.owner_id, c.name as company_name, p.full_name as worker_name
      into v
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      join public.profiles p on p.id = a.worker_id
     where a.id = p_application;
    if not found then raise exception 'Suradnja nije pronađena.'; end if;
    if v.status <> 'accepted' then raise exception 'Ocjenjuje se samo prihvaćena suradnja.'; end if;

    v_opens := public.rating_opens_at(v.start_at, v.end_at);
    if v_opens > now() then raise exception 'Suradnju možete ocijeniti nakon završetka posla.'; end if;
    if v_opens < now() - interval '60 days' then raise exception 'Rok za ocjenu (60 dana) je istekao.'; end if;

    if auth.uid() = v.worker_id then
        v_dir := 'worker_to_company'; v_ratee := v.owner_id; v_other := v.owner_id;
    elsif auth.uid() = v.owner_id then
        v_dir := 'company_to_worker'; v_ratee := v.worker_id; v_other := v.worker_id;
    else
        raise exception 'Ne možete ocijeniti ovu suradnju.';
    end if;

    if exists (select 1 from public.ratings where application_id = p_application and direction = v_dir) then
        raise exception 'Ovu suradnju ste već ocijenili.';
    end if;

    insert into public.ratings (application_id, job_id, company_id, rater_id, ratee_id, direction, stars, tags, comment)
    values (p_application, v.job_id, v.company_id, auth.uid(), v_ratee, v_dir, p_stars,
            coalesce((select array_agg(left(t, 40)) from unnest(coalesce(p_tags, '{}')) t where length(trim(t)) > 0), '{}'),
            trim(coalesce(p_comment, '')));

    -- obje strane ocijenile -> otkrij obje ocjene
    v_both := exists (select 1 from public.ratings where application_id = p_application and direction <> v_dir);
    if v_both then
        update public.ratings set revealed_at = now() where application_id = p_application and revealed_at is null;
        perform public.refresh_ratings(v.worker_id);
        perform public.refresh_ratings(v.owner_id);
    else
        -- javi drugoj strani da i ona ocijeni
        perform public.send_push(array[v_other],
            'Ocijenjeni ste',
            case when v_dir = 'worker_to_company'
                 then v.worker_name || ' je ocijenio/la suradnju. Ocijenite i vi da obje ocjene postanu vidljive.'
                 else v.company_name || ' je ocijenio suradnju. Ocijenite i vi da obje ocjene postanu vidljive.' end,
            jsonb_build_object('type', 'rating', 'application_id', p_application),
            'You have been rated',
            case when v_dir = 'worker_to_company'
                 then v.worker_name || ' rated your cooperation. Rate them too so both ratings become visible.'
                 else v.company_name || ' rated your cooperation. Rate them too so both ratings become visible.' end);
    end if;
    return 'ok';
end;
$$;

create or replace function public.ratings_daily()
returns void
language plpgsql security definer set search_path = public
as $$
declare
    u   uuid;
    rec record;
begin
    -- ocjene starije od 14 dana postaju vidljive i bez druge strane
    for u in
        with opened as (
            update public.ratings set revealed_at = now()
             where revealed_at is null and created_at < now() - interval '14 days'
            returning ratee_id
        )
        select distinct ratee_id from opened
    loop
        perform public.refresh_ratings(u);
    end loop;

    -- ocjenjivanje se upravo otvorilo -> javi objema stranama (koje još nisu ocijenile)
    for rec in
        select a.id, a.job_id, a.worker_id, c.owner_id, c.name as company_name, p.full_name as worker_name,
               exists (select 1 from public.ratings r where r.application_id = a.id and r.direction = 'worker_to_company') as worker_done,
               exists (select 1 from public.ratings r where r.application_id = a.id and r.direction = 'company_to_worker') as owner_done
          from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.companies c on c.id = j.company_id
          join public.profiles p on p.id = a.worker_id
         where a.status = 'accepted'
           and a.rating_notified_at is null
           and public.rating_opens_at(j.start_at, j.end_at) <= now()
           and public.rating_opens_at(j.start_at, j.end_at) > now() - interval '7 days'
    loop
        if not rec.worker_done then
            perform public.send_push(array[rec.worker_id], 'Ocijenite suradnju',
                'Kako je bilo kod ' || rec.company_name || '? Ocjena pomaže drugoj posadi.',
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id),
                'Rate the cooperation',
                'How was it at ' || rec.company_name || '? Your rating helps other crew.');
        end if;
        if not rec.owner_done then
            perform public.send_push(array[rec.owner_id], 'Ocijenite suradnju',
                'Kako je bilo raditi s ' || coalesce(nullif(rec.worker_name, ''), 'posadom') || '? Ocjena pomaže drugim poslodavcima.',
                jsonb_build_object('type', 'rating', 'application_id', rec.id, 'job_id', rec.job_id),
                'Rate the cooperation',
                'How was it working with ' || coalesce(nullif(rec.worker_name, ''), 'the crew') || '? Your rating helps other employers.');
        end if;
        update public.applications set rating_notified_at = now() where id = rec.id;
    end loop;
end;
$$;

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
            jsonb_build_object('type', 'job_removed'),
            'Job removed',
            'An administrator removed the job "' || v_title || '"'
            || case when coalesce(p_reason, '') <> '' then ': ' || p_reason else '.' end);
    end if;
end;
$$;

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
            jsonb_build_object('type', 'job_edited', 'job_id', p_job),
            'Job updated',
            'The employer updated the job "' || v_title || '". Please check the details.');
    end if;
end;
$$;
