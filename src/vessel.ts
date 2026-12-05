// Zajedničke oznake za plovila i uvjete za posadu (flota, objava oglasa, kartica oglasa).

export type VesselType = 'sailboat' | 'catamaran' | 'motor_yacht' | 'gulet' | 'mini_cruiser' | 'rib' | 'other';
export type CrewCabin = 'private' | 'shared' | 'forepeak' | 'saloon' | 'ashore' | 'none';
export type Food = 'provided' | 'allowance' | 'none';

export const VESSEL_TYPES: { value: VesselType; label: string; icon: string; plural: string }[] = [
  { value: 'sailboat', label: 'Jedrilica', icon: '⛵', plural: 'jedrilica' },
  { value: 'catamaran', label: 'Katamaran', icon: '⛵', plural: 'katamarana' },
  { value: 'motor_yacht', label: 'Motorna jahta', icon: '🛥', plural: 'motornih jahti' },
  { value: 'gulet', label: 'Gulet', icon: '🚢', plural: 'guleta' },
  { value: 'mini_cruiser', label: 'Mini cruiser', icon: '🛳', plural: 'mini cruisera' },
  { value: 'rib', label: 'Gumenjak / RIB', icon: '🚤', plural: 'gumenjaka' },
  { value: 'other', label: 'Ostalo', icon: '⚓', plural: 'ostalih' },
];

export const CREW_CABINS: { value: CrewCabin; label: string }[] = [
  { value: 'private', label: 'Zasebna kabina' },
  { value: 'shared', label: 'Dijeljena kabina' },
  { value: 'forepeak', label: 'Kabina na pramcu' },
  { value: 'saloon', label: 'Ležaj u salonu' },
  { value: 'ashore', label: 'Smještaj na kopnu' },
  { value: 'none', label: 'Bez smještaja' },
];

export const FOODS: { value: Food; label: string }[] = [
  { value: 'provided', label: 'Hrana osigurana' },
  { value: 'allowance', label: 'Džeparac za hranu' },
  { value: 'none', label: 'Hrana nije uključena' },
];

export function vesselTypeLabel(t: string | null | undefined) {
  return VESSEL_TYPES.find((v) => v.value === t) ?? null;
}

export function cabinLabel(c: string | null | undefined) {
  return CREW_CABINS.find((x) => x.value === c)?.label ?? null;
}

export function foodLabel(f: string | null | undefined, allowance?: number | null) {
  const base = FOODS.find((x) => x.value === f)?.label ?? null;
  if (f === 'allowance' && allowance) return `Džeparac ${Math.round(Number(allowance))} €/dan`;
  return base;
}

// "Katamaran · 12,8 m · 10 gostiju"
export function vesselLine(type?: string | null, length?: number | null, guests?: number | null): string {
  const parts: string[] = [];
  const t = vesselTypeLabel(type);
  if (t && t.value !== 'other') parts.push(t.label);
  if (length) parts.push(`${String(Number(length)).replace('.', ',')} m`);
  if (guests) parts.push(`${guests} ${guests === 1 ? 'gost' : guests < 5 ? 'gosta' : 'gostiju'}`);
  return parts.join(' · ');
}

// oznaka za posadu: dobri uvjeti zeleno, ostali neutralno
export function conditionChips(cabin?: string | null, food?: string | null, allowance?: number | null) {
  const out: { text: string; good: boolean }[] = [];
  const c = cabinLabel(cabin);
  if (c) out.push({ text: `🛏 ${c}`, good: cabin === 'private' });
  const f = foodLabel(food, allowance);
  if (f) out.push({ text: `🍽 ${f}`, good: food === 'provided' || food === 'allowance' });
  return out;
}

// flota po vrstama, svaka u svom redu: ["⛵ 7 jedrilica", "🛥 2 motornih jahti"]
export function fleetLines(vessels: { vessel_type: string }[]): string[] {
  const counts = new Map<string, number>();
  vessels.forEach((v) => counts.set(v.vessel_type, (counts.get(v.vessel_type) ?? 0) + 1));
  return VESSEL_TYPES.filter((t) => counts.has(t.value)).map((t) => {
    const n = counts.get(t.value)!;
    return `${t.icon} ${n} ${n === 1 ? t.label.toLowerCase() : t.plural}`;
  });
}

// sažetak flote u jednom redu (za uske prikaze)
export function fleetSummary(vessels: { vessel_type: string }[]): string {
  const counts = new Map<string, number>();
  vessels.forEach((v) => counts.set(v.vessel_type, (counts.get(v.vessel_type) ?? 0) + 1));
  return VESSEL_TYPES.filter((t) => counts.has(t.value))
    .map((t) => {
      const n = counts.get(t.value)!;
      return `${t.icon} ${n} ${n === 1 ? t.label.toLowerCase() : t.plural}`;
    })
    .join('  ·  ');
}
