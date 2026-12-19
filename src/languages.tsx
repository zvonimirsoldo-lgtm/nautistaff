// JEZICI S RAZINOM ZNANJA (v2.41)
//  posada:  worker_profiles.lang_levels = [{ c: 'en', l: 2 }]
//  oglas:   jobs.lang_req               = [{ c: 'en', l: 2, req: true }]
//  razina:  1 = A1–A2, 2 = B1–B2, 3 = C1–C2, 4 = izvorni govornik
//  Sve je vektorsko: točkice su nacrtani krugovi, zvjezdica/kvačica/uskličnik su ikone.
import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Text } from './ui';
import { Icon } from './icons';
import { C } from './theme';
import { tr } from './i18n';
import { supabase } from './supabase';

export type LangLevel = { c: string; l: number };
export type LangReq = { c: string; l: number; req: boolean };

// popis jezika: hr/en naziv; prvih 7 su "brzi" jezici
export const LANGS: { c: string; hr: string; en: string }[] = [
  { c: 'hr', hr: 'Hrvatski', en: 'Croatian' },
  { c: 'en', hr: 'Engleski', en: 'English' },
  { c: 'de', hr: 'Njemački', en: 'German' },
  { c: 'it', hr: 'Talijanski', en: 'Italian' },
  { c: 'fr', hr: 'Francuski', en: 'French' },
  { c: 'cs', hr: 'Češki', en: 'Czech' },
  { c: 'pl', hr: 'Poljski', en: 'Polish' },
  { c: 'es', hr: 'Španjolski', en: 'Spanish' },
  { c: 'nl', hr: 'Nizozemski', en: 'Dutch' },
  { c: 'sl', hr: 'Slovenski', en: 'Slovenian' },
  { c: 'sk', hr: 'Slovački', en: 'Slovak' },
  { c: 'hu', hr: 'Mađarski', en: 'Hungarian' },
  { c: 'ru', hr: 'Ruski', en: 'Russian' },
  { c: 'uk', hr: 'Ukrajinski', en: 'Ukrainian' },
  { c: 'sv', hr: 'Švedski', en: 'Swedish' },
  { c: 'no', hr: 'Norveški', en: 'Norwegian' },
  { c: 'da', hr: 'Danski', en: 'Danish' },
  { c: 'fi', hr: 'Finski', en: 'Finnish' },
  { c: 'pt', hr: 'Portugalski', en: 'Portuguese' },
  { c: 'el', hr: 'Grčki', en: 'Greek' },
  { c: 'tr', hr: 'Turski', en: 'Turkish' },
  { c: 'ro', hr: 'Rumunjski', en: 'Romanian' },
  { c: 'bg', hr: 'Bugarski', en: 'Bulgarian' },
  { c: 'sr', hr: 'Srpski', en: 'Serbian' },
  { c: 'bs', hr: 'Bosanski', en: 'Bosnian' },
  { c: 'mk', hr: 'Makedonski', en: 'Macedonian' },
  { c: 'sq', hr: 'Albanski', en: 'Albanian' },
  { c: 'he', hr: 'Hebrejski', en: 'Hebrew' },
  { c: 'ar', hr: 'Arapski', en: 'Arabic' },
  { c: 'zh', hr: 'Kineski', en: 'Chinese' },
  { c: 'ja', hr: 'Japanski', en: 'Japanese' },
];
export const QUICK_LANGS = ['hr', 'en', 'de', 'it', 'fr', 'cs', 'pl'];
export const CEFR = ['', 'A1–A2', 'B1–B2', 'C1–C2'];

export const langName = (c: string) => { const x = LANGS.find((l) => l.c === c); return x ? tr(x.hr, x.en) : c.toUpperCase(); };
export const levelText = (l: number) => (l >= 4 ? tr('izvorni govornik', 'native speaker') : CEFR[l] ?? '');

// tekst za stari stupac "languages" (uvijek hrvatski) – vide ga starije verzije aplikacije i admin
export function levelsToText(list: LangLevel[]): string {
  return list.map((x) => {
    const n = LANGS.find((l) => l.c === x.c)?.hr ?? x.c.toUpperCase();
    return `${n} ${x.l >= 4 ? 'izvorni' : CEFR[x.l]}`;
  }).join(', ');
}

export function asLevels(v: unknown): LangLevel[] {
  return Array.isArray(v) ? v.filter((x) => x && typeof x.c === 'string' && x.l >= 1 && x.l <= 4) : [];
}
export function asReqs(v: unknown): LangReq[] {
  return asLevels(v).map((x: any) => ({ c: x.c, l: x.l, req: x.req !== false }));
}

// usporedba traženog i ponuđenog
export function langMatch(req: LangReq[], have: LangLevel[]) {
  const level = (c: string) => have.find((h) => h.c === c)?.l ?? 0;
  const items = req.map((r) => ({ ...r, have: level(r.c), ok: level(r.c) >= r.l }));
  return { items, missingRequired: items.filter((i) => i.req && !i.ok), missingOptional: items.filter((i) => !i.req && !i.ok) };
}

// ---------------- prikaz razine: točkice / zvjezdica ----------------
export function LevelDots(props: { level: number; color?: string; size?: number }) {
  const col = props.color ?? C.sky;
  const s = props.size ?? 7;
  if (props.level >= 4) return <Icon name="star" size={s * 2} color={col} />;
  return (
    <View style={{ flexDirection: 'row', gap: s * 0.45, alignItems: 'center' }}>
      {[1, 2, 3].map((i) => (
        <View key={i} style={{
          width: s, height: s, borderRadius: s, borderWidth: 1.2, borderColor: col,
          backgroundColor: i <= props.level ? col : 'transparent',
        }} />
      ))}
    </View>
  );
}

export function LangCode(props: { c: string }) {
  return (
    <View style={{ minWidth: 26, height: 20, borderRadius: 6, backgroundColor: '#0c4a6e', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
      <Text style={{ color: '#7dd3fc', fontSize: 10.5, fontWeight: '800' }}>{props.c.toUpperCase()}</Text>
    </View>
  );
}

// mala oznaka "EN ●●○"
export function LangChip(props: { x: LangLevel }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '800' }}>{props.x.c.toUpperCase()}</Text>
      <LevelDots level={props.x.l} size={6} color={C.muted} />
    </View>
  );
}
export function LangChips(props: { list: LangLevel[] }) {
  if (!props.list.length) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{props.list.map((x) => <LangChip key={x.c} x={x} />)}</View>;
}

// odabir razine (4 polja)
function LevelPicker(props: { value: number; onChange: (l: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[1, 2, 3, 4].map((l) => {
        const on = props.value === l;
        return (
          <Pressable key={l} onPress={() => props.onChange(l)} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={levelText(l)}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9, borderWidth: 1,
              borderColor: on ? C.sky : C.border, backgroundColor: on ? C.sky : 'transparent' }}>
            <View style={{ height: 14, justifyContent: 'center' }}><LevelDots level={l} color={on ? C.bg : C.muted} /></View>
            <Text style={{ color: on ? '#0c4a6e' : C.dim, fontSize: 9.5, fontWeight: on ? '800' : '400', marginTop: 2 }} numberOfLines={1}>
              {l >= 4 ? tr('izvorni', 'native') : CEFR[l]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// dodavanje jezika: brzi gumbi + pretraživanje
function AddLanguage(props: { exclude: string[]; onAdd: (c: string) => void }) {
  const [q, setQ] = useState('');
  const quick = QUICK_LANGS.filter((c) => !props.exclude.includes(c));
  const needle = q.trim().toLowerCase();
  const found = needle
    ? LANGS.filter((l) => !props.exclude.includes(l.c) && (l.hr.toLowerCase().includes(needle) || l.en.toLowerCase().includes(needle) || l.c === needle)).slice(0, 6)
    : [];
  return (
    <View>
      <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 6, marginBottom: 6 }}>{tr('DODAJ JEZIK', 'ADD LANGUAGE')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {quick.map((c) => (
          <Pressable key={c} onPress={() => props.onAdd(c)} hitSlop={4}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: '#334155', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Icon name="plus" size={13} color={C.muted} />
            <Text style={{ color: C.text, fontSize: 12.5 }}>{langName(c)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, marginTop: 8, backgroundColor: C.card }}>
        <Icon name="magnify" size={16} color={C.dim} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Traži drugi jezik…', 'Search another language…')} placeholderTextColor={C.dim}
          style={{ flex: 1, color: C.text, paddingVertical: 9, paddingHorizontal: 8, fontSize: 14 }} />
      </View>
      {found.map((l) => (
        <Pressable key={l.c} onPress={() => { props.onAdd(l.c); setQ(''); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: C.cardAlt }}>
          <LangCode c={l.c} />
          <Text style={{ color: C.text, flex: 1 }}>{tr(l.hr, l.en)}</Text>
          <Icon name="plus" size={16} color={C.sky} />
        </Pressable>
      ))}
      {needle && !found.length ? <Text style={{ color: C.dim, fontSize: 12, marginTop: 6 }}>{tr('Nema tog jezika na popisu.', 'That language is not on the list.')}</Text> : null}
    </View>
  );
}

function LangRowHead(props: { c: string; onRemove: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
      <LangCode c={props.c} />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 15, flex: 1 }}>{langName(props.c)}</Text>
      <Pressable onPress={props.onRemove} hitSlop={10} accessibilityLabel={tr('Ukloni jezik', 'Remove language')}>
        <Icon name="close" size={18} color={C.dim} />
      </Pressable>
    </View>
  );
}
const rowBox = { borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 10, marginBottom: 8, backgroundColor: C.bg } as const;

// ---------------- POSADA: jezici u profilu ----------------
export function LangLevelsEditor(props: { value: LangLevel[]; onChange: (v: LangLevel[]) => void; legacy?: string }) {
  const v = props.value;
  const set = (c: string, l: number) => props.onChange(v.map((x) => (x.c === c ? { ...x, l } : x)));
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{tr('Jezici koje govorim', 'Languages I speak')}</Text>
      <Text style={{ color: C.dim, fontSize: 11.5, marginBottom: 8 }}>
        {tr('Dodirnite razinu. Poslodavci vide jezike uz vašu prijavu.', 'Tap a level. Employers see your languages with your application.')}
      </Text>
      {!v.length && props.legacy ? (
        <Text style={{ color: C.amberLight, fontSize: 12, marginBottom: 8 }}>
          {tr('Ranije upisano:', 'Previously entered:')} {props.legacy} – {tr('odaberite jezike s popisa.', 'please choose the languages from the list.')}
        </Text>
      ) : null}
      {v.map((x) => (
        <View key={x.c} style={rowBox}>
          <LangRowHead c={x.c} onRemove={() => props.onChange(v.filter((y) => y.c !== x.c))} />
          <LevelPicker value={x.l} onChange={(l) => set(x.c, l)} />
        </View>
      ))}
      {v.length < 12 ? <AddLanguage exclude={v.map((x) => x.c)} onAdd={(c) => props.onChange([...v, { c, l: c === 'hr' ? 4 : 2 }])} /> : null}
    </View>
  );
}

// ---------------- POSLODAVAC: traženi jezici u oglasu ----------------
export function LangReqEditor(props: { value: LangReq[]; onChange: (v: LangReq[]) => void }) {
  const v = props.value;
  const upd = (c: string, p: Partial<LangReq>) => props.onChange(v.map((x) => (x.c === c ? { ...x, ...p } : x)));
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>{tr('Traženi jezici (neobavezno)', 'Required languages (optional)')}</Text>
      {v.map((x) => (
        <View key={x.c} style={rowBox}>
          <LangRowHead c={x.c} onRemove={() => props.onChange(v.filter((y) => y.c !== x.c))} />
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 4 }}>{tr('Najmanje:', 'At least:')}</Text>
          <LevelPicker value={x.l} onChange={(l) => upd(x.c, { l })} />
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
            {[true, false].map((req) => {
              const on = x.req === req;
              return (
                <Pressable key={String(req)} onPress={() => upd(x.c, { req })}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: on ? C.sky : C.border, backgroundColor: on ? C.sky : 'transparent' }}>
                  <Text style={{ color: on ? C.bg : C.muted, fontWeight: on ? '800' : '600', fontSize: 13 }}>
                    {req ? tr('Obavezno', 'Required') : tr('Poželjno', 'Preferred')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {v.length < 6 ? <AddLanguage exclude={v.map((x) => x.c)} onAdd={(c) => props.onChange([...v, { c, l: 2, req: true }])} /> : null}
    </View>
  );
}

// ---------------- OGLAS: okvir "Jezici" (posada vidi što ispunjava) ----------------
export function JobLangBox(props: { req: LangReq[]; mine?: LangLevel[] | null }) {
  if (!props.req.length) return null;
  const have = props.mine ?? null;
  const m = langMatch(props.req, have ?? []);
  return (
    <View style={{ marginTop: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 }}>
        <Icon name="web" size={14} color={C.sky} />
        <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800' }}>{tr('JEZICI', 'LANGUAGES')}</Text>
      </View>
      {m.items.map((i) => {
        const ok = have ? i.ok : null;
        return (
          <View key={i.c} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
            {ok === null ? <Icon name="circle-small" size={16} color={C.dim} />
              : ok ? <Icon name="check-circle" size={16} color={C.green} />
              : <Icon name="alert-circle-outline" size={16} color={C.amberLight} />}
            <LangCode c={i.c} />
            <Text style={{ color: ok === false ? C.amberLight : C.text, fontSize: 13 }}>{langName(i.c)}</Text>
            <LevelDots level={i.l} size={6} color={ok === false ? C.amberLight : C.sky} />
            <Text style={{ color: C.dim, fontSize: 11 }}>{levelText(i.l)}{i.l < 4 ? '+' : ''}</Text>
            <Text style={{ color: C.dim, fontSize: 11, fontStyle: 'italic' }}>{i.req ? tr('obavezno', 'required') : tr('poželjno', 'preferred')}</Text>
          </View>
        );
      })}
      {have && (m.missingRequired.length || m.missingOptional.length) ? (
        <Text style={{ color: C.dim, fontSize: 11, marginTop: 5 }}>
          {tr('Prijava je moguća. Jezike dodajete u Profil → Osobni podaci.', 'You can still apply. Add languages under Profile → Personal details.')}
        </Text>
      ) : null}
    </View>
  );
}

// ---------------- KANDIDAT: ispunjava li jezike ----------------
export function CandidateLangMatch(props: { req: LangReq[]; have: LangLevel[] }) {
  if (!props.req.length) return null;
  const m = langMatch(props.req, props.have);
  const bad = m.missingRequired;
  const opt = m.missingOptional;
  const missText = (xs: typeof bad) => xs.map((i) => `${langName(i.c)} ${levelText(i.l)}`).join(', ');
  return (
    <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10,
      backgroundColor: bad.length ? 'rgba(251,191,36,0.08)' : 'rgba(52,211,153,0.08)' }}>
      <Icon name={bad.length ? 'alert-circle-outline' : 'check-circle'} size={16} color={bad.length ? C.amberLight : C.green} style={{ marginTop: 1 }} />
      <Text style={{ color: bad.length ? C.amberLight : C.green, fontSize: 13, fontWeight: '700', flex: 1 }}>
        {bad.length
          ? `${tr('Nedostaje:', 'Missing:')} ${missText(bad)} (${tr('obavezno', 'required')})`
          : tr('Ispunjava obavezne jezike', 'Meets the required languages')}
        {!bad.length && opt.length ? <Text style={{ color: C.dim, fontWeight: '400' }}>{` · ${tr('bez poželjnog:', 'without preferred:')} ${missText(opt)}`}</Text> : null}
      </Text>
    </View>
  );
}

// jezici prijavljenog člana posade (za usporedbu na oglasima)
export function useMyLangs(userId?: string | null): LangLevel[] | null {
  const [v, setV] = useState<LangLevel[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabase.from('worker_profiles').select('lang_levels').eq('user_id', userId).maybeSingle()
      .then(({ data, error }) => { if (live && !error) setV(asLevels((data as any)?.lang_levels)); });
    return () => { live = false; };
  }, [userId]);
  return v;
}
