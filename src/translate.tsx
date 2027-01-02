// GUMB "PREVEDI" (v2.48): korisnički tekstovi (opis oglasa, naslov, licence, "O meni") na jezik aplikacije.
// Prevodi Edge funkcija "prevedi" (DeepL); ključ je samo na serveru. Prijevod se pamti na serveru i ovdje dok je aplikacija otvorena.
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from './ui';
import { C } from './theme';
import { getLang, tr } from './i18n';
import { Icon } from './icons';
import { supabase } from './supabase';
import { Alert } from './alert';

const memo = new Map<string, string>();      // `${cilj}|${tekst}` -> prijevod

// gruba procjena jezika – gumb se prikazuje samo kad tekst (vjerojatno) nije na jeziku aplikacije
const HR_WORDS = /\b(i|je|za|na|u|se|od|do|s|sa|te|ili|smo|su|biti|tražimo|posao|iskustvo|rad|plovila|posade|baze|godina)\b/gi;
const EN_WORDS = /\b(the|and|for|with|we|are|is|to|of|our|you|your|experience|looking|crew|work|years|required)\b/gi;
function looksHr(t: string): boolean {
  if (/[čćžšđ]/i.test(t)) return true;
  return (t.match(HR_WORDS)?.length ?? 0) > (t.match(EN_WORDS)?.length ?? 0);
}
function needsTranslation(t: string, target: 'HR' | 'EN'): boolean {
  if (t.length < 3) return false;
  if (target === 'EN') return looksHr(t);
  return !looksHr(t) && (t.match(EN_WORDS)?.length ?? 0) > 0;
}

type State = { on: boolean; busy: boolean; res: string[] | null; same: boolean };

export function useTranslate(texts: (string | null | undefined)[]) {
  const list = texts.map((t) => (t ?? '').trim());
  const target = getLang() === 'en' ? 'EN' : 'HR';
  const [s, setS] = useState<State>({ on: false, busy: false, res: null, same: false });
  const has = list.some((t) => t && needsTranslation(t, target));

  async function toggle() {
    if (s.busy) return;
    if (s.on) return setS({ ...s, on: false });
    if (s.res) return setS({ ...s, on: true });
    const known = list.map((t) => (t ? memo.get(`${target}|${t}`) : ''));
    if (known.every((k) => k !== undefined)) return setS({ on: true, busy: false, res: known as string[], same: false });
    setS({ ...s, busy: true });
    const { data, error } = await supabase.functions.invoke('prevedi', { body: { texts: list, target } });
    const r = data as { ok?: boolean; message?: string; translations?: (string | null)[]; detected?: (string | null)[] } | null;
    if (error || !r?.ok || !r.translations) {
      setS({ ...s, busy: false });
      return Alert.alert(tr('Prijevod nije uspio', 'Translation failed'), r?.message ?? tr('Pokušajte ponovno malo kasnije.', 'Please try again a little later.'));
    }
    const res = list.map((t, i) => r.translations![i] ?? t);
    list.forEach((t, i) => { if (t) memo.set(`${target}|${t}`, res[i]); });
    // DeepL je prepoznao da je tekst već na jeziku aplikacije
    const same = (r.detected ?? []).filter(Boolean).every((d) => (d ?? '').toUpperCase().startsWith(target));
    setS({ on: true, busy: false, res, same: same && (r.detected ?? []).some(Boolean) });
  }

  const out = list.map((t, i) => (s.on && s.res ? s.res[i] || t : t));
  const button = has ? (
    <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button"
      style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
      {s.busy ? <ActivityIndicator size="small" color={C.sky} /> : <Icon name="translate" size={16} color={C.sky} />}
      <Text style={{ color: C.sky, fontWeight: '800', fontSize: 13 }}>
        {s.on ? tr('Prikaži izvornik', 'Show original') : tr('Prevedi', 'Translate')}
      </Text>
      {s.on ? (
        <Text style={{ color: C.dim, fontSize: 11 }}>
          {s.same ? tr('· tekst je već na hrvatskom', '· the text is already in English') : tr('· strojni prijevod (DeepL)', '· machine translation (DeepL)')}
        </Text>
      ) : null}
    </Pressable>
  ) : null;
  return { out, button };
}

// samostalni blok teksta s gumbom (npr. "O meni")
export function TranslatableText(props: { text: string; style?: any }) {
  const t = useTranslate([props.text]);
  return (
    <View>
      <Text style={props.style}>{t.out[0]}</Text>
      {t.button}
    </View>
  );
}

// PRIJEVOD NA ENGLESKI (admin poruke, v2.53): vraća prijevode istim redom; prazan tekst ostaje prazan
export async function translateToEn(texts: string[]): Promise<string[]> {
  const list = texts.map((t) => (t ?? '').trim());
  const { data, error } = await supabase.functions.invoke('prevedi', { body: { texts: list, target: 'EN' } });
  const r = data as { ok?: boolean; message?: string; translations?: (string | null)[] } | null;
  if (error || !r?.ok || !r.translations) throw new Error(r?.message ?? 'Prijevod trenutno nije dostupan.');
  return list.map((t, i) => (t ? r.translations![i] ?? t : ''));
}
