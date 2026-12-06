import { useEffect, useState } from 'react';

// base: true = posao u bazi (bez plovila i uvjeta za posadu; ugovor na određeno / neodređeno)
export const CATEGORIES: { id: string; name: string; base?: boolean }[] = [
  { id: 'skipper', name: 'Skiper' },
  { id: 'hostess', name: 'Hostesa' },
  { id: 'chef', name: 'Kuhar' },
  { id: 'deckhand', name: 'Mornar' },
  { id: 'cleaner', name: 'Čistačica', base: true },
  { id: 'mechanic', name: 'Serviser', base: true },
  { id: 'technician', name: 'Tehničar', base: true },
  { id: 'basemanager', name: 'Base manager', base: true },
];

export const isBaseJob = (category: string) => !!CATEGORIES.find((c) => c.id === category)?.base;

// "ugovor na određeno · 6 mj." / "ugovor na neodređeno"
export function contractLabel(contract?: string | null, months?: number | null): string {
  if (contract === 'permanent') return 'ugovor na neodređeno';
  if (contract === 'fixed') return `ugovor na određeno${months ? ` · ${months} mj.` : ''}`;
  return '';
}

// razdoblje posla: na moru "pet 18.12. 17:00 → pet 25.12. 17:00", u bazi "od pon 1.4.2027. · ugovor na određeno · 6 mj."
export function jobPeriodText(j: { start_at: string; end_at?: string | null; contract?: string | null; contract_months?: number | null }): string {
  if (!j.contract) return formatRange(j.start_at, j.end_at);
  const s = new Date(parseTs(j.start_at));
  return `od ${DAYS[s.getDay()]} ${s.getDate()}.${s.getMonth() + 1}.${s.getFullYear()}. · ${contractLabel(j.contract, j.contract_months)}`;
}

export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;

// Postgres vraća vrijeme s 6 decimala sekunde; skratimo na 3 da ga svaki mobitel sigurno pročita
export function parseTs(value: string | null | undefined): number {
  if (!value) return 0;
  return Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'ISTEKLO';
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

export function formatDateTime(value: string): string {
  const d = new Date(parseTs(value));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}. u ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// "sub, 29.11. 17:00 → sub, 6.12. 17:00" (ili kraće ako je isti dan)
export function formatRange(startIso: string, endIso: string | null | undefined): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const s = new Date(parseTs(startIso));
  const part = (d: Date) => `${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}. ${p(d.getHours())}:${p(d.getMinutes())}`;
  if (!endIso) return part(s);
  const e = new Date(parseTs(endIso));
  if (sameDay(s, e)) return `${part(s)}–${p(e.getHours())}:${p(e.getMinutes())}`;
  return `${part(s)} → ${part(e)}`;
}

export function daysLabel(n: number): string {
  return n % 10 === 1 && n % 100 !== 11 ? `${n} dan` : `${n} dana`;
}

export function formatPay(amount: number, unit: string): string {
  const label = unit === 'hour' ? '/ sat' : unit === 'week' ? '/ tjedan' : unit === 'month' ? '/ mjesečno' : '/ dan';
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
  if (!e) return 'Nepoznata greška.';
  if (typeof e === 'string') return e;
  const anyE = e as { message?: string };
  return anyE.message ?? 'Nepoznata greška.';
}

// Supabase ponekad vraća povezani zapis kao objekt, a ponekad kao listu
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}
