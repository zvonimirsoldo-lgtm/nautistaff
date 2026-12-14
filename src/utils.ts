import { useEffect, useState } from 'react';
import { getLang, tr } from './i18n';

// base: true = posao u bazi (bez plovila i uvjeta za posadu; ugovor na određeno / neodređeno)
// name se čita na trenutnom jeziku (getter), hr je uvijek hrvatski naziv
export const CATEGORIES: { id: string; name: string; hr: string; base?: boolean }[] = [
  { id: 'skipper', hr: 'Skiper', get name() { return tr('Skiper', 'Skipper'); } },
  { id: 'hostess', hr: 'Hostesa', get name() { return tr('Hostesa', 'Hostess'); } },
  { id: 'chef', hr: 'Kuhar', get name() { return tr('Kuhar', 'Chef'); } },
  { id: 'deckhand', hr: 'Mornar', get name() { return tr('Mornar', 'Deckhand'); } },
  { id: 'cleaner', hr: 'Čistačica', get name() { return tr('Čistačica', 'Cleaner'); }, base: true },
  { id: 'mechanic', hr: 'Serviser', get name() { return tr('Serviser', 'Mechanic'); }, base: true },
  { id: 'technician', hr: 'Tehničar', get name() { return tr('Tehničar', 'Technician'); }, base: true },
  { id: 'basemanager', hr: 'Base manager', get name() { return tr('Base manager', 'Base manager'); }, base: true },
];

export const isBaseJob = (category: string) => !!CATEGORIES.find((c) => c.id === category)?.base;

// "ugovor na određeno · 6 mj." / "ugovor na neodređeno"
export function contractLabel(contract?: string | null, months?: number | null): string {
  if (contract === 'permanent') return tr('ugovor na neodređeno', 'permanent contract');
  if (contract === 'fixed') return tr(`ugovor na određeno${months ? ` · ${months} mj.` : ''}`, `fixed-term contract${months ? ` · ${months} mo.` : ''}`);
  return '';
}

// razdoblje posla: na moru "pet 18.12. 17:00 → pet 25.12. 17:00", u bazi "od pon 1.4.2027. · ugovor na određeno · 6 mj."
export function jobPeriodText(j: { start_at: string; end_at?: string | null; contract?: string | null; contract_months?: number | null }): string {
  if (!j.contract) return formatRange(j.start_at, j.end_at);
  const s = new Date(parseTs(j.start_at));
  return `${tr('od', 'from')} ${days()[s.getDay()]} ${s.getDate()}.${s.getMonth() + 1}.${s.getFullYear()}. · ${contractLabel(j.contract, j.contract_months)}`;
}

export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;

// Postgres vraća vrijeme s 6 decimala sekunde; skratimo na 3 da ga svaki mobitel sigurno pročita
export function parseTs(value: string | null | undefined): number {
  if (!value) return 0;
  return Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return tr('ISTEKLO', 'EXPIRED');
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d} d ${p(h)} h ${p(m)} min`;
  return `${p(h)}:${p(m)}:${p(s)}`;
}

const DAYS = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const days = () => (getLang() === 'en' ? DAYS_EN : DAYS);

export function formatDateTime(value: string): string {
  const d = new Date(parseTs(value));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${days()[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}. ${tr('u', 'at')} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// "sub, 29.11. 17:00 → sub, 6.12. 17:00" (ili kraće ako je isti dan)
export function formatRange(startIso: string, endIso: string | null | undefined): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const s = new Date(parseTs(startIso));
  const part = (d: Date) => `${days()[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}. ${p(d.getHours())}:${p(d.getMinutes())}`;
  if (!endIso) return part(s);
  const e = new Date(parseTs(endIso));
  if (sameDay(s, e)) return `${part(s)}–${p(e.getHours())}:${p(e.getMinutes())}`;
  return `${part(s)} → ${part(e)}`;
}

// lang 'hr' za tekst koji se sprema u bazu (uvijek hrvatski)
export function daysLabel(n: number, lang = getLang()): string {
  if (lang === 'en') return n === 1 ? '1 day' : `${n} days`;
  return n % 10 === 1 && n % 100 !== 11 ? `${n} dan` : `${n} dana`;
}

export function formatPay(amount: number, unit: string): string {
  const label = unit === 'hour' ? tr('/ sat', '/ hour') : unit === 'week' ? tr('/ tjedan', '/ week') : unit === 'month' ? tr('/ mjesečno', '/ month') : tr('/ dan', '/ day');
  return `${Math.round(Number(amount))} € ${label}`;
}

// Sat koji "kuca" svake sekunde, za odbrojavanje
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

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

export function errorText(e: unknown): string {
  if (!e) return tr('Nepoznata greška.', 'Unknown error.');
  if (typeof e === 'string') return e;
  const anyE = e as { message?: string };
  return anyE.message ?? tr('Nepoznata greška.', 'Unknown error.');
}

// Supabase ponekad vraća povezani zapis kao objekt, a ponekad kao listu
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}
