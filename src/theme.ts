// BOJE I TEMA (v2.46: tamna + svijetla "white edition")
// C je jedan objekt koji koriste svi ekrani. Promjena teme prepiše njegove vrijednosti
// (applyTheme) i App.tsx ponovno iscrta aplikaciju (ključ Root-a sadrži temu), isto kao kod jezika.
// Izbor: 'system' (prema mobitelu, zadano) | 'dark' | 'light' – pamti se na uređaju.
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';
export type ThemePref = 'system' | ThemeMode;

const DARK = {
  bg: '#020617',
  card: '#0c1629',
  cardAlt: '#111c33',
  border: '#1c2b44',
  text: '#f8fafc',
  muted: '#94a3b8',
  dim: '#64748b',
  sky: '#38bdf8',
  skyDark: '#0ea5e9',
  amber: '#f59e0b',
  amberLight: '#fbbf24',
  green: '#34d399',
  red: '#f87171',
  orange: '#fb923c',
  // dodatno (v2.46) – mjesta koja su prije imala upisane tamne boje
  bar: '#0b1a33',        // gornja i donja traka, kutije na ekranu prijave
  toast: '#0b1324',      // kratka poruka na dnu
  avatarBg: '#1e293b',   // podloga slike/inicijala
  logoBg: '#0f2a4a',     // podloga loga bez slike
  line: '#334155',       // tanke crte, prazne zvjezdice, ručka prozora
  lineStrong: '#475569',
  textSoft: '#cbd5e1',   // malo prigušeni tekst
  skyText: '#7dd3fc',    // tekst na plavoj podlozi (odabrana oznaka)
};

const LIGHT: typeof DARK = {
  bg: '#f4f7fb',
  card: '#ffffff',
  cardAlt: '#eef3f9',
  border: '#dbe3ee',
  text: '#0b1324',
  muted: '#475569',
  dim: '#64748b',
  sky: '#0284c7',
  skyDark: '#0369a1',
  amber: '#f59e0b',
  amberLight: '#d97706',
  green: '#059669',
  red: '#dc2626',
  orange: '#ea580c',
  bar: '#ffffff',
  toast: '#0b1324',
  avatarBg: '#e2e8f0',
  logoBg: '#e0f2fe',
  line: '#cbd5e1',
  lineStrong: '#94a3b8',
  textSoft: '#334155',
  skyText: '#0369a1',
};

export const C = { ...DARK };

const KEY = 'nautistaff.theme';
let pref: ThemePref = 'system';
let mode: ThemeMode = 'dark';
const listeners = new Set<(m: ThemeMode) => void>();
const styleRefreshers = new Set<() => void>();

function resolve(p: ThemePref): ThemeMode {
  if (p !== 'system') return p;
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';   // nepoznato -> tamna (kao do sad)
}

function apply(m: ThemeMode, force = false) {
  if (m === mode && !force) return;
  mode = m;
  Object.assign(C, m === 'light' ? LIGHT : DARK);
  styleRefreshers.forEach((f) => f());
  listeners.forEach((f) => f(m));
}

export function getThemeMode(): ThemeMode { return mode; }
export function getThemePref(): ThemePref { return pref; }
export function isLight() { return mode === 'light'; }

export function setThemePref(p: ThemePref) {
  pref = p;
  try { AsyncStorage.setItem(KEY, p).catch(() => {}); } catch { /* bez pamćenja */ }
  apply(resolve(p));
  prefListeners.forEach((f) => f(p));
}

// pokreće se jednom pri startu (prije prvog crtanja ekrana)
export async function loadTheme(): Promise<void> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === 'dark' || v === 'light' || v === 'system') pref = v;
  } catch { /* zadano: prema mobitelu */ }
  apply(resolve(pref), true);
}

// "prema mobitelu": promjena noćnog načina na mobitelu odmah mijenja temu
Appearance.addChangeListener(() => { if (pref === 'system') apply(resolve('system')); });

// stilovi napravljeni jednom (StyleSheet) se ponovno izračunaju pri promjeni teme
export function onThemeStyles(f: () => void) { styleRefreshers.add(f); }

const prefListeners = new Set<(p: ThemePref) => void>();
export function onThemePref(f: (p: ThemePref) => void) { prefListeners.add(f); return () => { prefListeners.delete(f); }; }

// za App.tsx: tema kao dio ključa (promjena -> ponovno iscrtavanje)
export function onThemeMode(f: (m: ThemeMode) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
