// FLOTA KAO TABLICA (samo web na računalu): pretraga, filtri, sortiranje.
// Za tvrtke s puno plovila (40+). Na mobitelu ostaje popis kartica (FleetScreen).
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Btn } from '../../components';
import { supabase } from '../../supabase';
import { C } from '../../theme';
import { tr } from '../../i18n';
import { Icon, IconName } from '../../icons';
import { cabinLabel, foodLabel, VESSEL_TYPES, vesselTypeLabel } from '../../vessel';
import { FilterSelect, inRange, Pill, RangeInput, SearchBox, Sort, sortBy, StatTile, TableHead, TableRow } from '../../webui';
import type { Vessel } from './FleetScreen';

type Key = 'model' | 'name' | 'type' | 'marina' | 'length' | 'guests' | 'jobs';
const ALL = '__all';

export default function FleetTable(props: {
  companyId: string; vessels: Vessel[]; onEdit: (v: Vessel) => void; onNew: () => void; onPostFor?: (vesselId: string) => void;
}) {
  const [q, setQ] = useState('');
  const [type, setType] = useState<string>(ALL);
  const [marina, setMarina] = useState<string>(ALL);
  const [gFrom, setGFrom] = useState(''); const [gTo, setGTo] = useState('');
  const [lFrom, setLFrom] = useState(''); const [lTo, setLTo] = useState('');
  const [sort, setSort] = useState<Sort<Key>>({ key: 'model', asc: true });
  const [activeJobs, setActiveJobs] = useState<Record<string, number>>({});

  // broj aktivnih oglasa po plovilu
  useEffect(() => {
    supabase.from('jobs').select('vessel_id').eq('company_id', props.companyId).eq('status', 'active')
      .then(({ data }) => {
        const m: Record<string, number> = {};
        ((data ?? []) as { vessel_id: string | null }[]).forEach((j) => { if (j.vessel_id) m[j.vessel_id] = (m[j.vessel_id] ?? 0) + 1; });
        setActiveJobs(m);
      });
  }, [props.companyId, props.vessels]);

  const v = props.vessels;
  const typeCounts = useMemo(() => {
    const m = new Map<string, number>();
    v.forEach((x) => m.set(x.vessel_type, (m.get(x.vessel_type) ?? 0) + 1));
    return m;
  }, [v]);
  const marinas = useMemo(() => Array.from(new Set(v.map((x) => x.home_marina.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'hr')), [v]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const f = v.filter((x) =>
      (type === ALL || x.vessel_type === type) &&
      (marina === ALL || x.home_marina.trim() === marina) &&
      inRange(x.guests, gFrom, gTo) && inRange(x.length_m == null ? null : Number(x.length_m), lFrom, lTo) &&
      (!t || [x.model, x.name, x.home_marina].some((s) => (s ?? '').toLowerCase().includes(t))));
    const get: Record<Key, (x: Vessel) => string | number | null> = {
      model: (x) => x.model || null, name: (x) => x.name || null, type: (x) => vesselTypeLabel(x.vessel_type)?.label ?? '', marina: (x) => x.home_marina || null,
      length: (x) => (x.length_m == null ? null : Number(x.length_m)), guests: (x) => x.guests, jobs: (x) => activeJobs[x.id] ?? 0,
    };
    return sortBy(f, get[sort.key], sort.asc);
  }, [v, q, type, marina, gFrom, gTo, lFrom, lTo, sort, activeJobs]);

  const filtered = list.length !== v.length;
  const reset = () => { setQ(''); setType(ALL); setMarina(ALL); setGFrom(''); setGTo(''); setLFrom(''); setLTo(''); };
  const top = Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 2);

  const COLS: { key: Key | null; label: string; flex: number }[] = [
    { key: 'type', label: tr('KATEGORIJA', 'CATEGORY'), flex: 1.3 }, { key: 'model', label: 'MODEL', flex: 1.6 }, { key: 'name', label: tr('IME', 'NAME'), flex: 1.2 },
    { key: 'marina', label: tr('MATIČNA MARINA', 'HOME MARINA'), flex: 1.5 },
    { key: 'length', label: tr('DULJINA', 'LENGTH'), flex: 0.8 }, { key: 'guests', label: tr('GOSTI / KABINE', 'GUESTS / CABINS'), flex: 1 }, { key: null, label: tr('UVJETI ZA POSADU', 'CREW CONDITIONS'), flex: 2 },
    { key: 'jobs', label: tr('OGLASI', 'JOBS'), flex: 0.9 }, { key: null, label: tr('RADNJE', 'ACTIONS'), flex: 1.2 },
  ];

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="sail-boat" size={22} color={C.sky} style={{ marginRight: 8 }} />
          <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>{tr('Moja flota', 'My fleet')}</Text>
        </View>
        <Btn title={tr('Dodaj plovilo', 'Add boat')} icon="plus" small onPress={props.onNew} />
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <StatTile icon="sail-boat" label={tr('Ukupno plovila', 'Total boats')} value={v.length} />
        {top.map(([t, n]) => {
          const vt = vesselTypeLabel(t);
          return <StatTile key={t} icon={(vt?.icon ?? 'boat:other') as IconName} label={vt?.label ?? tr('Ostalo', 'Other')} value={n} />;
        })}
        <StatTile icon="map-marker-outline" label={tr('Marine', 'Marinas')} value={marinas.length} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10, marginBottom: 10 }}>
        <SearchBox value={q} onChange={setQ} placeholder={tr('Traži po modelu, imenu ili marini…', 'Search by model, name or marina…')} />
        <FilterSelect label={tr('KATEGORIJA', 'CATEGORY')} value={type} onChange={setType} width={160}
          options={[{ value: ALL, label: tr('Sve kategorije', 'All categories') }, ...VESSEL_TYPES.filter((t) => typeCounts.has(t.value)).map((t) => ({ value: t.value as string, label: `${t.label} (${typeCounts.get(t.value)})` }))]} />
        <FilterSelect label={tr('MATIČNA MARINA', 'HOME MARINA')} value={marina} onChange={setMarina} width={170}
          options={[{ value: ALL, label: tr('Sve marine', 'All marinas') }, ...marinas.map((m) => ({ value: m, label: m }))]} />
        <RangeInput label={tr('GOSTI', 'GUESTS')} from={gFrom} to={gTo} onFrom={setGFrom} onTo={setGTo} />
        <RangeInput label={tr('DULJINA (m)', 'LENGTH (m)')} from={lFrom} to={lTo} onFrom={setLFrom} onTo={setLTo} />
        {filtered ? <Btn title={tr('Poništi filtre', 'Clear filters')} icon="filter-off-outline" small variant="ghost" onPress={reset} /> : null}
      </View>

      <TableHead cols={COLS} sort={sort} onSort={setSort} />
      {list.length === 0 ? (
        <Text style={{ color: C.dim, textAlign: 'center', marginTop: 30 }}>{v.length ? tr('Nijedno plovilo ne odgovara filtrima.', 'No boats match the filters.') : tr('Još nema plovila. Kliknite „Dodaj plovilo".', 'No boats yet. Click “Add boat”.')}</Text>
      ) : list.map((x) => {
        const vt = vesselTypeLabel(x.vessel_type);
        const n = activeJobs[x.id] ?? 0;
        const cond = [cabinLabel(x.crew_cabin), foodLabel(x.food, x.food_allowance)].filter(Boolean).join(' · ');
        return (
          <TableRow key={x.id} onPress={() => props.onEdit(x)}>
            <View style={{ flex: 1.3, flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
              <Icon name={(vt?.icon ?? 'boat:other') as IconName} size={18} color={C.sky} style={{ marginRight: 8 }} />
              <Text style={{ color: C.muted, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{vt?.label ?? '—'}</Text>
            </View>
            <Text style={{ flex: 1.6, color: C.text, fontWeight: '700', fontSize: 13, paddingRight: 6 }} numberOfLines={1}>{x.model || '—'}</Text>
            <Text style={{ flex: 1.2, color: x.name ? C.sky : C.dim, fontSize: 13, paddingRight: 6 }} numberOfLines={1}>{x.name || '—'}</Text>
            <Text style={{ flex: 1.5, color: C.text, fontSize: 13, paddingRight: 6 }} numberOfLines={1}>{x.home_marina || '—'}</Text>
            <Text style={{ flex: 0.8, color: C.text, fontSize: 13 }}>{x.length_m ? `${String(Number(x.length_m)).replace('.', ',')} m` : '—'}</Text>
            <Text style={{ flex: 1, color: C.text, fontSize: 13 }}>{x.guests ?? '—'} / {x.cabins ?? '—'}</Text>
            <Text style={{ flex: 2, color: C.muted, fontSize: 12, paddingRight: 6 }} numberOfLines={2}>{cond || '—'}</Text>
            <View style={{ flex: 0.9 }}>{n ? <Pill text={`${n} ${n === 1 ? tr('aktivan', 'active') : tr('aktivna', 'active')}`} color={C.sky} /> : <Text style={{ color: C.dim }}>—</Text>}</View>
            <View style={{ flex: 1.2, flexDirection: 'row', alignItems: 'center' }}>
              <Pressable onPress={() => props.onEdit(x)} hitSlop={4}
                style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                <Icon name="pencil-outline" size={16} color={C.muted} />
              </Pressable>
              {props.onPostFor ? (
                <Pressable onPress={() => props.onPostFor!(x.id)} hitSlop={4}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(245,158,11,0.5)', paddingHorizontal: 9, marginLeft: 6, opacity: pressed ? 0.6 : 1 })}>
                  <Icon name="plus" size={14} color={C.amberLight} style={{ marginRight: 3 }} />
                  <Text style={{ color: C.amberLight, fontSize: 12, fontWeight: '700' }}>{tr('Oglas', 'Job')}</Text>
                </Pressable>
              ) : null}
            </View>
          </TableRow>
        );
      })}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <Text style={{ color: C.dim, fontSize: 12 }}>{tr(`Prikazano ${list.length} od ${v.length} plovila`, `Showing ${list.length} of ${v.length} boats`)}</Text>
        <Text style={{ color: C.dim, fontSize: 12 }}>{tr('Klik na naslov stupca = sortiranje · klik na red = uređivanje', 'Click a column title = sort · click a row = edit')}</Text>
      </View>
    </View>
  );
}
