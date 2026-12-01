// =====================================================================
// NautiStaff Live – serverska funkcija "provjera-oib"
// Provjerava tvrtku u Sudskom registru RH (sudreg-data.gov.hr) po OIB-u
// i upisuje službene podatke uz tvrtku poslodavca.
//
// Tajne (Supabase -> Edge Functions -> Secrets):
//   SUDREG_CLIENT_ID, SUDREG_CLIENT_SECRET  – s portala sudreg-data.gov.hr
//   (SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY Supabase daje sam;
//    ako nedostaje, dodajte tajnu SERVICE_ROLE_KEY = vaš "secret" ključ)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUDREG = 'https://sudreg-data.gov.hr/api';
const MAX_CHECKS_PER_HOUR = 5;

// ---------- pomoćne funkcije (bez ovisnosti, testirane) ----------

// OIB kontrolna znamenka (ISO 7064, MOD 11,10)
export function oibValid(oib: string): boolean {
  if (!/^\d{11}$/.test(oib)) return false;
  let a = 10;
  for (let i = 0; i < 10; i++) {
    a = (a + Number(oib[i])) % 10;
    if (a === 0) a = 10;
    a = (a * 2) % 11;
  }
  let control = 11 - a;
  if (control === 10) control = 0;
  return control === Number(oib[10]);
}

function first<T>(x: T | T[] | null | undefined): T | undefined {
  if (x == null) return undefined;
  return Array.isArray(x) ? x[0] : x;
}

export type RegistryData = {
  name: string | null;
  short_name: string | null;
  mbs: string | null;
  status: number | null;
  address: string | null;
  legal_form: string | null;
};

// Iz odgovora registra izvlači ono što nam treba (registar ponekad vraća objekt, ponekad listu)
// deno-lint-ignore no-explicit-any
export function parseSubject(d: any): RegistryData {
  const tv = first(d.tvrtka) ?? first(d.tvrtke);
  const sk = first(d.skracena_tvrtka) ?? first(d.skracene_tvrtke);
  const sj = first(d.sjediste) ?? first(d.sjedista);
  const po = first(d.pravni_oblik) ?? first(d.pravni_oblici);
  const street = sj
    ? [sj.ulica, [sj.kucni_broj, sj.kucni_podbroj].filter((v: unknown) => v != null && v !== '').join('')]
        .filter((v: unknown) => v != null && v !== '').join(' ')
    : '';
  const address = sj ? [street, sj.naziv_naselja].filter((v: unknown) => v != null && v !== '').join(', ') : '';
  const form = po?.vrsta_pravnog_oblika?.naziv ?? po?.naziv ?? po?.vrsta_pravnog_oblika?.kratica ?? po?.kratica ?? null;
  const statusNum = d.status == null ? null : Number(d.status);
  return {
    name: tv?.ime ?? sk?.ime ?? null,
    short_name: sk?.ime ?? null,
    mbs: d.mbs != null ? String(d.mbs) : null,
    status: statusNum != null && !Number.isNaN(statusNum) ? statusNum : null,
    address: address || null,
    legal_form: form,
  };
}

// ---------- pristup registru ----------

let cached: { token: string; exp: number } | null = null;

async function sudregToken(force = false): Promise<string> {
  if (!force && cached && cached.exp > Date.now() + 60_000) return cached.token;
  const id = Deno.env.get('SUDREG_CLIENT_ID');
  const secret = Deno.env.get('SUDREG_CLIENT_SECRET');
  if (!id || !secret) throw new Error('NO_CREDS');
  const res = await fetch(`${SUDREG}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + btoa(`${id}:${secret}`),
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error('TOKEN_' + res.status);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 21600) * 1000 };
  return cached.token;
}

// deno-lint-ignore no-explicit-any
async function lookup(oib: string): Promise<any | null> {
  const url = `${SUDREG}/javni/detalji_subjekta?tip_identifikatora=oib&identifikator=${oib}&expand_relations=true`;
  let token = await sudregToken();
  let res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) {
    token = await sudregToken(true);
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  }
  if (res.status === 404 || res.status === 204) return null;
  if (res.status === 429) throw new Error('BUSY');
  if (res.status === 401 || res.status === 403) throw new Error('UNAUTHORIZED');
  if (!res.ok) throw new Error('HTTP_' + res.status);
  const text = await res.text();
  if (!text.trim()) return null;
  let j = JSON.parse(text);
  if (Array.isArray(j)) j = j[0];
  if (!j || (j.mbs == null && j.oib == null)) return null;
  return j;
}

// ---------- glavni dio ----------

// CORS: dopušta poziv iz web stranice (preglednik inače blokira poziv na drugu adresu)
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...CORS, 'Content-Type': 'application/json' } });

const MESSAGES: Record<string, string> = {
  NO_CREDS: 'Provjera još nije podešena: nedostaju pristupni podaci za Sudski registar.',
  BUSY: 'Sudski registar je trenutno zauzet. Pokušajte ponovno za minutu.',
  UNAUTHORIZED: 'Sudski registar je odbio pristup. Provjerite pristupne podatke i je li račun na portalu potvrđen e-mailom.',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY');
    if (!serviceKey) return json({ ok: false, message: 'Na serveru nedostaje ključ (SERVICE_ROLE_KEY).' });
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

    // tko poziva
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await admin.auth.getUser(jwt);
    const user = u?.user;
    if (!user) return json({ ok: false, message: 'Niste prijavljeni.' });

    const body = await req.json().catch(() => ({}));
    const oib = String(body?.oib ?? '').replace(/\s/g, '');
    if (!oibValid(oib)) return json({ ok: false, message: 'OIB nije ispravan (11 znamenki s ispravnom kontrolnom znamenkom).' });

    const { data: company, error: cErr } = await admin.from('companies').select('id').eq('owner_id', user.id).maybeSingle();
    if (cErr) return json({ ok: false, message: 'Greška baze: ' + cErr.message });
    if (!company) return json({ ok: false, message: 'Prvo upišite podatke o tvrtki.' });

    // isti OIB već koristi druga tvrtka u aplikaciji
    const { data: other } = await admin.from('companies').select('id').eq('oib', oib).neq('id', company.id).limit(1);
    if (other && other.length) {
      return json({ ok: false, message: 'Ovaj OIB je već povezan s drugim računom u aplikaciji. Ako je to greška, javite se administratoru.' });
    }

    // najviše 5 provjera na sat po korisniku
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await admin.from('registry_checks').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('created_at', since);
    if ((count ?? 0) >= MAX_CHECKS_PER_HOUR) {
      return json({ ok: false, message: 'Previše provjera u kratkom vremenu. Pokušajte ponovno za sat vremena.' });
    }

    let subject = null;
    try {
      subject = await lookup(oib);
    } catch (e) {
      const code = (e as Error).message;
      return json({ ok: false, message: MESSAGES[code] ?? `Sudski registar nije dostupan (${code}). Pokušajte kasnije.` });
    }

    await admin.from('registry_checks').insert({ user_id: user.id, oib, found: !!subject });

    const now = new Date().toISOString();
    if (!subject) {
      await admin.from('companies').update({
        oib, registry_ok: false, registry_name: null, registry_short_name: null, registry_mbs: null,
        registry_status: null, registry_address: null, registry_legal_form: null, registry_checked_at: now,
      }).eq('id', company.id);
      return json({ ok: true, found: false });
    }

    const r = parseSubject(subject);
    const active = r.status === 1;
    const { error: upErr } = await admin.from('companies').update({
      oib,
      registry_ok: active,
      registry_name: r.name,
      registry_short_name: r.short_name,
      registry_mbs: r.mbs,
      registry_status: r.status,
      registry_address: r.address,
      registry_legal_form: r.legal_form,
      registry_checked_at: now,
    }).eq('id', company.id);
    if (upErr) return json({ ok: false, message: 'Podaci nisu spremljeni: ' + upErr.message });

    return json({ ok: true, found: true, active, data: r });
  } catch (e) {
    return json({ ok: false, message: 'Greška na serveru: ' + (e as Error).message });
  }
});
