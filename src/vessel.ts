// Zajedničke oznake za plovila i uvjete za posadu (flota, objava oglasa, kartica oglasa).
import type { IconName } from './icons';
import { getLang, tr } from './i18n';

export type VesselType = 'sailboat' | 'catamaran' | 'motor_yacht' | 'speedboat' | 'gulet' | 'mini_cruiser' | 'rib' | 'other';
export type CrewCabin = 'private' | 'shared' | 'forepeak' | 'saloon' | 'ashore' | 'none';
export type Food = 'provided' | 'allowance' | 'none';

// label/plural se čitaju na trenutnom jeziku (getter); hr je hrvatski naziv koji se sprema u bazu i služi za prepoznavanje starih oglasa
export const VESSEL_TYPES: { value: VesselType; hr: string; label: string; icon: IconName; plural: string }[] = [
  { value: 'sailboat', hr: 'Jedrilica', get label() { return tr('Jedrilica', 'Sailboat'); }, icon: 'boat:sailboat', get plural() { return tr('jedrilica', 'sailboats'); } },
  { value: 'catamaran', hr: 'Katamaran', get label() { return tr('Katamaran', 'Catamaran'); }, icon: 'boat:catamaran', get plural() { return tr('katamarana', 'catamarans'); } },
  { value: 'motor_yacht', hr: 'Motorna jahta', get label() { return tr('Motorna jahta', 'Motor yacht'); }, icon: 'boat:motor_yacht', get plural() { return tr('motornih jahti', 'motor yachts'); } },
  { value: 'speedboat', hr: 'Gliser', get label() { return tr('Gliser', 'Speedboat'); }, icon: 'boat:speedboat', get plural() { return tr('glisera', 'speedboats'); } },
  { value: 'gulet', hr: 'Gulet', get label() { return tr('Gulet', 'Gulet'); }, icon: 'boat:gulet', get plural() { return tr('guleta', 'gulets'); } },
  { value: 'mini_cruiser', hr: 'Mini cruiser', get label() { return tr('Mini cruiser', 'Mini cruiser'); }, icon: 'boat:mini_cruiser', get plural() { return tr('mini cruisera', 'mini cruisers'); } },
  { value: 'rib', hr: 'Gumenjak / RIB', get label() { return tr('Gumenjak / RIB', 'RIB'); }, icon: 'boat:rib', get plural() { return tr('gumenjaka', 'RIBs'); } },
  { value: 'other', hr: 'Ostalo', get label() { return tr('Ostalo', 'Other'); }, icon: 'boat:other', get plural() { return tr('ostalih', 'other'); } },
];

export const CREW_CABINS: { value: CrewCabin; label: string }[] = [
  { value: 'private', get label() { return tr('Zasebna kabina', 'Private cabin'); } },
  { value: 'shared', get label() { return tr('Dijeljena kabina', 'Shared cabin'); } },
  { value: 'forepeak', get label() { return tr('Kabina na pramcu', 'Forepeak cabin'); } },
  { value: 'saloon', get label() { return tr('Ležaj u salonu', 'Saloon berth'); } },
  { value: 'ashore', get label() { return tr('Smještaj na kopnu', 'Accommodation ashore'); } },
  { value: 'none', get label() { return tr('Bez smještaja', 'No accommodation'); } },
];

export const FOODS: { value: Food; label: string }[] = [
  { value: 'provided', get label() { return tr('Hrana osigurana', 'Food provided'); } },
  { value: 'allowance', get label() { return tr('Džeparac za hranu', 'Food allowance'); } },
  { value: 'none', get label() { return tr('Hrana nije uključena', 'Food not included'); } },
];

// "Lagoon 42 · Bella" (model je obavezan, ime neobavezno)
export function vesselDisplay(v: { model?: string | null; name?: string | null }): string {
  const m = (v.model ?? '').trim();
  const n = (v.name ?? '').trim();
  return n ? (m ? `${m} · ${n}` : n) : m;
}

// kategorija oglasa; stari oglasi (prije flote) nemaju vessel_type, nego samo naziv vrste ("Motorna jahta")
export function jobVesselType(vesselType?: string | null, vessel?: string | null): VesselType | null {
  if (vesselType && VESSEL_TYPES.some((t) => t.value === vesselType)) return vesselType as VesselType;
  const v = (vessel ?? '').trim().toLowerCase();
  if (!v) return null;
  const hit = VESSEL_TYPES.find((t) => v === t.hr.toLowerCase() || v.startsWith(t.hr.toLowerCase() + ' '));
  return hit ? hit.value : null;
}

// "Lagoon 42 · Bella" -> { model, name }; naziv jednak kategoriji ("Katamaran") -> prazno
export function splitVessel(vessel?: string | null): { model: string; name: string } {
  const v = (vessel ?? '').trim();
  if (!v || VESSEL_TYPES.some((t) => t.hr.toLowerCase() === v.toLowerCase())) return { model: '', name: '' };
  const i = v.indexOf(' · ');
  return i < 0 ? { model: v, name: '' } : { model: v.slice(0, i).trim(), name: v.slice(i + 3).trim() };
}

// "Lagoon 42 · Bella · Katamaran · 12,8 m · 10 gostiju" (naziv se ne ponavlja ako je jednak vrsti)
export function jobVesselText(j: { vessel?: string | null; vessel_type?: string | null; vessel_length?: number | null; vessel_guests?: number | null }): string {
  const type = jobVesselType(j.vessel_type, j.vessel);
  const line = vesselLine(type, j.vessel_length ?? null, j.vessel_guests ?? null);
  const name = j.vessel && j.vessel !== vesselTypeLabel(type)?.hr ? j.vessel : '';
  return [name, line].filter(Boolean).join(' · ');
}

export function vesselTypeLabel(t: string | null | undefined) {
  return VESSEL_TYPES.find((v) => v.value === t) ?? null;
}

export function cabinLabel(c: string | null | undefined) {
  return CREW_CABINS.find((x) => x.value === c)?.label ?? null;
}

export function foodLabel(f: string | null | undefined, allowance?: number | null) {
  const base = FOODS.find((x) => x.value === f)?.label ?? null;
  if (f === 'allowance' && allowance) return tr(`Džeparac ${Math.round(Number(allowance))} €/dan`, `Allowance ${Math.round(Number(allowance))} €/day`);
  return base;
}

// "Katamaran · 12,8 m · 10 gostiju"
export function vesselLine(type?: string | null, length?: number | null, guests?: number | null): string {
  const parts: string[] = [];
  const t = vesselTypeLabel(type);
  if (t && t.value !== 'other') parts.push(t.label);
  if (length) parts.push(`${String(Number(length)).replace('.', ',')} m`);
  if (guests) parts.push(getLang() === 'en' ? `${guests} ${guests === 1 ? 'guest' : 'guests'}` : `${guests} ${guests === 1 ? 'gost' : guests < 5 ? 'gosta' : 'gostiju'}`);
  return parts.join(' · ');
}

// oznaka za posadu: dobri uvjeti zeleno, ostali neutralno
export function conditionChips(cabin?: string | null, food?: string | null, allowance?: number | null) {
  const out: { text: string; good: boolean; icon: IconName }[] = [];
  const c = cabinLabel(cabin);
  if (c) out.push({ text: c, good: cabin === 'private', icon: cabin === 'ashore' ? 'home-outline' : 'bed-outline' });
  const f = foodLabel(food, allowance);
  if (f) out.push({ text: f, good: food === 'provided' || food === 'allowance', icon: food === 'allowance' ? 'cash' : 'silverware-fork-knife' });
  return out;
}

// flota po vrstama, svaka u svom redu: [{ icon, text: "7 jedrilica" }, ...]
export function fleetLines(vessels: { vessel_type: string }[]): { icon: IconName; text: string }[] {
  const counts = new Map<string, number>();
  vessels.forEach((v) => counts.set(v.vessel_type, (counts.get(v.vessel_type) ?? 0) + 1));
  return VESSEL_TYPES.filter((t) => counts.has(t.value)).map((t) => {
    const n = counts.get(t.value)!;
    return { icon: t.icon, text: `${n} ${n === 1 ? t.label.toLowerCase() : t.plural}` };
  });
}

// sažetak flote u jednom redu (za uske prikaze)
export function fleetSummary(vessels: { vessel_type: string }[]): string {
  const counts = new Map<string, number>();
  vessels.forEach((v) => counts.set(v.vessel_type, (counts.get(v.vessel_type) ?? 0) + 1));
  return VESSEL_TYPES.filter((t) => counts.has(t.value))
    .map((t) => {
      const n = counts.get(t.value)!;
      return `${n} ${n === 1 ? t.label.toLowerCase() : t.plural}`;
    })
    .join('  ·  ');
}
