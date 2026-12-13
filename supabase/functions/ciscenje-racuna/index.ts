// =====================================================================
// NautiStaff Live – serverska funkcija "ciscenje-racuna" (pokreće je pg_cron jednom dnevno)
//
//  1. Korisnicima neaktivnima 23 mjeseca pošalje e-mail upozorenje:
//     "prijavite se u 30 dana ili se račun briše".
//  2. Ako se ni nakon 30 dana nisu javili -> trajno brisanje računa i svih datoteka
//     (CV, dokumenti), uz zapis u admin_audit.
//  3. Briše administratorski zapisnik stariji od 3 godine.
//
// Tajne (Supabase -> Edge Functions -> Secrets):
//   CRON_KEY       – isti ključ kao u Vaultu (nautistaff_cron_key); bez njega funkcija ništa ne radi
//   BREVO_API_KEY  – Brevo API ključ za slanje e-maila; bez njega se NE šalju upozorenja i NE briše se nitko
// Proba bez ikakvih promjena: POST s tijelom {"dry_run": true}
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b, null, 2), { status, headers: { 'Content-Type': 'application/json' } });

const BUCKETS = ['cv', 'certificates', 'avatars'] as const; // avatars = fotografija profila / logo tvrtke (v2.31)
const MAX_PER_RUN = 50;          // sigurnosna granica po jednom pokretanju
const SENDER = { email: 'noreply@nautistaff.com', name: 'NautiStaff Live' };

type Due = { stage: 'warn' | 'delete'; id: string; email: string; full_name: string; last_active: string; warned_at: string | null };

async function sendWarning(apiKey: string, to: Due): Promise<boolean> {
  const name = to.full_name?.trim() || '';
  const html = `
    <p>Pozdrav${name ? ' ' + name : ''},</p>
    <p>vaš račun na <b>NautiStaff Live</b> (${to.email}) nije korišten gotovo dvije godine.</p>
    <p>U skladu s našom Politikom privatnosti, račun i svi podaci (profil, CV, dokumenti, oglasi i prijave)
       bit će <b>trajno obrisani za 30 dana</b>.</p>
    <p><b>Želite li zadržati račun?</b> Dovoljno je da se u tom roku prijavite u aplikaciju ili na
       <a href="https://nautistaff.com">nautistaff.com</a>.</p>
    <p>Ako vam račun više ne treba, ne morate ništa poduzimati.</p>
    <p>Lijep pozdrav,<br>NautiStaff Live<br><a href="mailto:lea@nautistaff.com">lea@nautistaff.com</a></p>`;
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: to.email, name: name || undefined }],
      subject: 'Vaš NautiStaff Live račun bit će obrisan za 30 dana',
      htmlContent: html,
    }),
  });
  return r.ok;
}

Deno.serve(async (req) => {
  try {
    const cronKey = Deno.env.get('CRON_KEY');
    if (!cronKey || req.headers.get('x-cron-key') !== cronKey) return json({ ok: false, message: 'Nedozvoljeno.' }, 401);

    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY');
    if (!serviceKey) return json({ ok: false, message: 'Nedostaje SERVICE_ROLE_KEY.' });
    const brevoKey = Deno.env.get('BREVO_API_KEY');
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    const body = await req.json().catch(() => ({}));
    const dryRun = !!body?.dry_run;

    const { data, error } = await db.rpc('inactive_accounts_due');
    if (error) return json({ ok: false, message: 'Greška baze: ' + error.message });
    const due = (data ?? []) as Due[];
    const warn = due.filter((d) => d.stage === 'warn').slice(0, MAX_PER_RUN);
    const del = due.filter((d) => d.stage === 'delete').slice(0, MAX_PER_RUN);

    if (dryRun) {
      return json({ ok: true, dry_run: true, upozoriti: warn.map((d) => d.email), obrisati: del.map((d) => d.email), brevo_kljuc: !!brevoKey });
    }
    // bez e-maila nema upozorenja, a bez upozorenja nitko se ne smije brisati
    if (!brevoKey) return json({ ok: false, message: 'Nedostaje BREVO_API_KEY – ništa nije poslano ni obrisano.' });

    // 1. upozorenja
    const warned: string[] = [];
    const warnFailed: string[] = [];
    for (const d of warn) {
      if (await sendWarning(brevoKey, d)) warned.push(d.id);
      else warnFailed.push(d.email);
    }
    if (warned.length) await db.rpc('mark_inactive_warned', { p_ids: warned });

    // 2. brisanje (samo oni koji su upozoreni prije više od 30 dana)
    const deleted: string[] = [];
    const delFailed: string[] = [];
    for (const d of del) {
      let ok = true;
      for (const bucket of BUCKETS) {
        const paths = new Set<string>();
        const { data: list } = await db.storage.from(bucket).list(d.id, { limit: 1000 });
        for (const f of list ?? []) if (f.name) paths.add(`${d.id}/${f.name}`);
        if (bucket === 'certificates') {
          const { data: rows } = await db.from('certificates').select('file_path').eq('user_id', d.id);
          for (const r of rows ?? []) if (r.file_path) paths.add(r.file_path);
        } else if (bucket === 'cv') {
          const { data: w } = await db.from('worker_profiles').select('cv_path').eq('user_id', d.id).maybeSingle();
          if (w?.cv_path) paths.add(w.cv_path);
        }
        if (paths.size) {
          const { error: rmErr } = await db.storage.from(bucket).remove([...paths]);
          if (rmErr) { ok = false; break; }
        }
      }
      if (!ok) { delFailed.push(d.email); continue; }
      await db.from('admin_audit').insert({
        admin_id: null, admin_email: 'automatski', action: 'auto_delete_inactive',
        target_id: d.id, target_email: d.email, reason: 'Neaktivan 24 mj., upozoren ' + (d.warned_at ?? '').slice(0, 10),
      });
      const { error: delErr } = await db.auth.admin.deleteUser(d.id);
      if (delErr) delFailed.push(d.email); else deleted.push(d.email);
    }

    // 3. stari zapisnik
    const { data: purged } = await db.rpc('purge_old_admin_audit');

    return json({ ok: true, upozoreno: warned.length, upozorenje_nije_uspjelo: warnFailed, obrisano: deleted, brisanje_nije_uspjelo: delFailed, obrisano_iz_zapisnika: purged ?? 0 });
  } catch (e) {
    return json({ ok: false, message: 'Greška: ' + (e instanceof Error ? e.message : String(e)) });
  }
});
