// JEZIK APLIKACIJE (HR / EN)
// Tekstovi se pišu kao par: tr('Prijava', 'Log in'). Hrvatski je uvijek prvi i ostaje zadani.
// Jezik se pamti na uređaju. Komponente koje prikazuju tekst koriste useLang(), pa se odmah osvježe.
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from './ui';
import { C } from './theme';

export type Lang = 'hr' | 'en';
const KEY = 'nautistaff.lang';

// zadani jezik je hrvatski (i kad je mobitel na engleskom); korisnik ga mijenja prekidačem HR | EN
let current: Lang = 'hr';
const listeners = new Set<(l: Lang) => void>();

export function getLang(): Lang { return current; }

// tekst na odabranom jeziku (koristi se i izvan komponenti, npr. u porukama Alert)
export function tr(hr: string, en: string): string {
  return current === 'en' ? en : hr;
}

export function setLang(l: Lang) {
  if (l === current) return;
  current = l;
  try { AsyncStorage.setItem(KEY, l).catch(() => {}); } catch { /* bez pamćenja */ }
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = l;
  listeners.forEach((f) => f(l));
}

// učita zapamćeni jezik (poziva se jednom pri pokretanju)
export async function loadLang(): Promise<void> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === 'hr' || v === 'en') {
      current = v;
      listeners.forEach((f) => f(v));
    }
  } catch {
    // ostaje procjena prema uređaju
  }
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = current;
}

// komponenta se ponovno iscrta kad se promijeni jezik
export function useLang(): Lang {
  const [l, setL] = useState<Lang>(current);
  useEffect(() => {
    const f = (x: Lang) => setL(x);
    listeners.add(f);
    if (l !== current) setL(current);
    return () => { listeners.delete(f); };
  }, []);
  return l;
}

// prekidač HR | EN
export function LangToggle(props: { small?: boolean }) {
  const lang = useLang();
  const pad = props.small ? 8 : 11;
  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: C.border, borderRadius: 999, padding: 3, backgroundColor: C.card }}>
      {(['hr', 'en'] as Lang[]).map((l) => {
        const on = lang === l;
        return (
          <Pressable key={l} onPress={() => setLang(l)} hitSlop={6}
            accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={l === 'hr' ? 'Hrvatski' : 'English'}
            style={{ paddingHorizontal: pad, paddingVertical: 4, borderRadius: 999, backgroundColor: on ? C.sky : 'transparent' }}>
            <Text style={{ color: on ? C.bg : C.muted, fontWeight: '800', fontSize: 12 }}>{l.toUpperCase()}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
