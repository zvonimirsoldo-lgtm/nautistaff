// NautiStaff Live – Edge funkcija "prevedi" (v2.48)
// Prevodi korisničke tekstove (opis oglasa, naslov, licence, "O meni") preko DeepL-a.
//  * samo za prijavljene korisnike
//  * isti tekst se prevodi samo jednom (tablica translations), zatim se uzima iz pamćenja
//  * ograničenje: najviše 5 tekstova po zahtjevu, 6000 znakova; 30 000 novih znakova po korisniku dnevno
//  * DeepL ključ SAMO u Supabase secrets: DEEPL_API_KEY (nikad u aplikaciji)
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const MAX_TEXTS = 5, MAX_CHARS = 6000, DAILY = 30000;

async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ ok: false, message: 'Niste prijavljeni.' }, 401);

    const body = await req.json().catch(() => ({}));
    const target = body?.target === 'EN' ? 'EN' : 'HR';
    const texts: string[] = Array.isArray(body?.texts) ? body.texts.slice(0, MAX_TEXTS).map((t: unknown) => (typeof t === 'string' ? t : '')) : [];
    const total = texts.reduce((n, t) => n + t.length, 0);
    if (!texts.some((t) => t.trim())) return json({ ok: true, translations: texts, detected: texts.map(() => null) });
    if (total > MAX_CHARS) return json({ ok: false, message: 'Tekst je predugačak za prijevod.' }, 400);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const hashes = await Promise.all(texts.map((t) => sha(`${target}\n${t.trim()}`)));
    const { data: cached } = await admin.from('translations').select('hash, text_out, source_lang').in('hash', hashes);
    const hit = new Map((cached ?? []).map((r: any) => [r.hash, r]));

    const out: (string | null)[] = texts.map(() => null);
    const det: (string | null)[] = texts.map(() => null);
    const missing: number[] = [];
    texts.forEach((t, i) => {
      if (!t.trim()) { out[i] = t; return; }
      const c = hit.get(hashes[i]);
      if (c) { out[i] = c.text_out; det[i] = c.source_lang; } else missing.push(i);
    });

    if (missing.length) {
      const chars = missing.reduce((n, i) => n + texts[i].length, 0);
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: used } = await admin.from('translate_log').select('chars').eq('user_id', user.id).gte('created_at', since);
      const usedChars = (used ?? []).reduce((n: number, r: any) => n + (r.chars ?? 0), 0);
      if (usedChars + chars > DAILY) return json({ ok: false, message: 'Dnevno ograničenje prijevoda je dosegnuto. Pokušajte sutra.' }, 429);

      const key = Deno.env.get('DEEPL_API_KEY');
      if (!key) return json({ ok: false, message: 'Prijevod trenutno nije dostupan.' }, 503);
      const api = key.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'Authorization': `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: missing.map((i) => texts[i]), target_lang: target === 'EN' ? 'EN-GB' : 'HR' }),
      });
      if (!r.ok) return json({ ok: false, message: r.status === 456 ? 'Mjesečna kvota prijevoda je potrošena.' : 'Prijevod trenutno nije dostupan.' }, 502);
      const res = await r.json();
      const rows: any[] = [];
      missing.forEach((i, k) => {
        const tr = res?.translations?.[k];
        out[i] = tr?.text ?? texts[i];
        det[i] = tr?.detected_source_language ?? null;
        if (tr?.text) rows.push({ hash: hashes[i], target, source_lang: det[i], text_out: tr.text });
      });
      if (rows.length) await admin.from('translations').upsert(rows, { onConflict: 'hash' });
      await admin.from('translate_log').insert({ user_id: user.id, chars });
    }

    return json({ ok: true, translations: out, detected: det });
  } catch (_e) {
    return json({ ok: false, message: 'Prijevod trenutno nije dostupan.' }, 500);
  }
});
