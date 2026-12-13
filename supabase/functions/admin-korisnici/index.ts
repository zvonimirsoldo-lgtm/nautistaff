// =====================================================================
// NautiStaff Live – serverska funkcija "admin-korisnici"
// Samo za administratora:
//   block    – korisnik se više ne može prijaviti; njegovi aktivni oglasi se
//              zatvaraju, a prijave na čekanju povlače. Može se poništiti.
//   unblock  – ponovno dopušta prijavu
//   delete   – trajno briše račun i SVE podatke, uključujući učitane datoteke
//              (CV, dokumenti) iz pohrane. Ne može se poništiti.
// Svaka radnja upisuje se u zapisnik public.admin_audit.
//
// Tajne: ništa novo. SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY Supabase daje
// sam (ili tajna SERVICE_ROLE_KEY, kao kod provjera-oib).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown) =>
  new Response(JSON.stringify(b), { headers: { ...CORS, 'Content-Type': 'application/json' } });

const BUCKETS = ['cv', 'certificates', 'avatars'] as const; // avatars = fotografija profila / logo tvrtke (v2.31)
const BAN_FOREVER = '876000h'; // ~100 godina

type Body = { action?: string; user_id?: string; reason?: string; confirm_email?: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY');
    if (!serviceKey) return json({ ok: false, message: 'Na serveru nedostaje ključ (SERVICE_ROLE_KEY).' });
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    // 1. tko poziva – mora biti admin
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await db.auth.getUser(jwt);
    const me = u?.user;
    if (!me) return json({ ok: false, message: 'Niste prijavljeni.' });
    const { data: myProf } = await db.from('profiles').select('role').eq('id', me.id).maybeSingle();
    if (myProf?.role !== 'admin') return json({ ok: false, message: 'Samo administrator.' });

    // 2. što i nad kim
    const body = (await req.json().catch(() => ({}))) as Body;
    const action = body.action ?? '';
    const target = body.user_id ?? '';
    const reason = (body.reason ?? '').trim().slice(0, 300);
    if (!['block', 'unblock', 'delete'].includes(action)) return json({ ok: false, message: 'Nepoznata radnja.' });
    if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ ok: false, message: 'Neispravan korisnik.' });
    if (target === me.id) return json({ ok: false, message: 'Ne možete ovo napraviti nad vlastitim računom.' });

    const { data: tu, error: tuErr } = await db.auth.admin.getUserById(target);
    if (tuErr || !tu?.user) return json({ ok: false, message: 'Korisnik ne postoji.' });
    const email = tu.user.email ?? '';
    const { data: prof } = await db.from('profiles').select('role').eq('id', target).maybeSingle();
    if (prof?.role === 'admin') return json({ ok: false, message: 'Administratorski račun se ne može blokirati ni obrisati ovdje.' });

    const audit = (act: string) =>
      db.from('admin_audit').insert({
        admin_id: me.id, admin_email: me.email ?? '', action: act,
        target_id: target, target_email: email, reason,
      });

    // 3a. BLOKIRAJ
    if (action === 'block') {
      const { error } = await db.auth.admin.updateUserById(target, { ban_duration: BAN_FOREVER });
      if (error) return json({ ok: false, message: 'Blokiranje nije uspjelo: ' + error.message });
      const { data: comp } = await db.from('companies').select('id').eq('owner_id', target).maybeSingle();
      let jobsClosed = 0;
      if (comp?.id) {
        const { data: closed } = await db.from('jobs').update({ status: 'closed' })
          .eq('company_id', comp.id).eq('status', 'active').select('id');
        jobsClosed = closed?.length ?? 0;
      }
      const { data: wd } = await db.from('applications').update({ status: 'withdrawn' })
        .eq('worker_id', target).eq('status', 'pending').select('id');
      await db.from('push_tokens').delete().eq('user_id', target);
      await audit('block');
      return json({ ok: true, message: `Korisnik ${email} je blokiran.` +
        (jobsClosed ? ` Zatvoreno oglasa: ${jobsClosed}.` : '') +
        (wd?.length ? ` Povučeno prijava: ${wd.length}.` : '') });
    }

    // 3b. ODBLOKIRAJ
    if (action === 'unblock') {
      const { error } = await db.auth.admin.updateUserById(target, { ban_duration: 'none' });
      if (error) return json({ ok: false, message: 'Odblokiranje nije uspjelo: ' + error.message });
      await audit('unblock');
      return json({ ok: true, message: `Korisnik ${email} se ponovno može prijaviti.` });
    }

    // 3c. OBRIŠI TRAJNO
    if ((body.confirm_email ?? '').trim().toLowerCase() !== email.toLowerCase()) {
      return json({ ok: false, message: 'Upisani email ne odgovara korisniku.' });
    }
    // datoteke: sve u mapi korisnika + putanje zapisane u bazi (za svaki slučaj)
    let filesRemoved = 0;
    for (const bucket of BUCKETS) {
      const paths = new Set<string>();
      const { data: list } = await db.storage.from(bucket).list(target, { limit: 1000 });
      for (const f of list ?? []) if (f.name) paths.add(`${target}/${f.name}`);
      if (bucket === 'certificates') {
        const { data: rows } = await db.from('certificates').select('file_path').eq('user_id', target);
        for (const r of rows ?? []) if (r.file_path) paths.add(r.file_path);
      } else if (bucket === 'cv') {
        const { data: w } = await db.from('worker_profiles').select('cv_path').eq('user_id', target).maybeSingle();
        if (w?.cv_path) paths.add(w.cv_path);
      }
      if (paths.size) {
        const { data: rm, error } = await db.storage.from(bucket).remove([...paths]);
        if (error) return json({ ok: false, message: `Brisanje datoteka nije uspjelo (${bucket}): ${error.message}. Račun NIJE obrisan.` });
        filesRemoved += rm?.length ?? 0;
      }
    }
    await audit('delete');
    const { error: delErr } = await db.auth.admin.deleteUser(target);
    if (delErr) return json({ ok: false, message: 'Brisanje računa nije uspjelo: ' + delErr.message });
    return json({ ok: true, message: `Korisnik ${email} je trajno obrisan (datoteka obrisano: ${filesRemoved}).` });
  } catch (e) {
    return json({ ok: false, message: 'Greška: ' + (e instanceof Error ? e.message : String(e)) });
  }
});
