// MOJA FLOTA: plovila tvrtke + zadani uvjeti za posadu.
// Pri objavi oglasa odabere se plovilo, a njegovi podaci i uvjeti prepišu se u oglas
// (u oglasu se mogu promijeniti samo za taj posao).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { KeyboardScroll } from '../../keyboard';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Card, Chips, CondRow, Empty, Field, Screen, Title, useToast, BtnRow, useBigFont } from '../../components';
import { PLACES } from '../../places';
import { PlaceField, PlacePickerModal } from '../../placePicker';
import { C } from '../../theme';
import { tr } from '../../i18n';
import { errorText } from '../../utils';
import { IconText } from '../../icons';
import { useWideWeb } from '../../webui';
import FleetTable from './FleetTable';
import {
  CREW_CABINS, CrewCabin, Food, FOODS, fleetLines, VESSEL_TYPES, vesselDisplay, vesselLine, vesselTypeLabel, VesselType,
} from '../../vessel';

export type Vessel = {
  id: string; company_id: string; model: string; name: string; vessel_type: VesselType; home_marina: string;
  lat: number | null; lng: number | null; length_m: number | null; year_built: number | null;
  guests: number | null; cabins: number | null; crew_cabin: CrewCabin | null; food: Food | null;
  food_allowance: number | null; notes: string;
};

export async function loadVessels(companyId: string): Promise<Vessel[]> {
  const { data } = await supabase.from('vessels').select('*').eq('company_id', companyId).order('model').order('name');
  return (data ?? []) as Vessel[];
}

export default function FleetScreen(props: { companyId: string; legacyFleet?: string; onPostFor?: (vesselId: string) => void }) {
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [editing, setEditing] = useState<Vessel | 'new' | null>(null);

  const load = useCallback(async () => setVessels(await loadVessels(props.companyId)), [props.companyId]);
  useEffect(() => { load(); }, [load]);
  const wide = useWideWeb();

  // RAČUNALO (web): tablica s pretragom, filtrima i sortiranjem
  if (wide) {
    return (
      <Screen>
        <FleetTable companyId={props.companyId} vessels={vessels} onEdit={(v) => setEditing(v)} onNew={() => setEditing('new')} onPostFor={props.onPostFor} />
        <VesselForm
          visible={editing !== null}
          vessel={editing === 'new' ? null : editing}
          companyId={props.companyId}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title>{tr('Moja flota', 'My fleet')}</Title>
        <Btn title={tr('Dodaj plovilo', 'Add boat')} icon="plus" small onPress={() => setEditing('new')} />
      </View>
      {vessels.length > 0 ? (
        <Card style={{ paddingVertical: 10 }}>
          <Text style={{ color: C.text, fontWeight: '800', marginBottom: 4 }}>
            {tr(`${vessels.length} ${vessels.length === 1 ? 'plovilo' : 'plovila'} ukupno`, `${vessels.length} ${vessels.length === 1 ? 'boat' : 'boats'} in total`)}
          </Text>
          {fleetLines(vessels).map((l) => (
            <IconText key={l.text} icon={l.icon} size={13} style={{ marginTop: 4 }}>{l.text}</IconText>
          ))}
        </Card>
      ) : null}

      {props.legacyFleet && vessels.length === 0 ? (
        <Card style={{ borderColor: C.amber }}>
          <Text style={{ color: C.amberLight, fontSize: 12, fontWeight: '700' }}>{tr('Ranije upisana flota (tekst):', 'Previously entered fleet (text):')}</Text>
          <Text style={{ color: C.muted, fontSize: 13, marginTop: 4 }}>{props.legacyFleet}</Text>
          <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>{tr('Unesite ta plovila preko „Dodaj plovilo" – tekst se više ne prikazuje posadi.', 'Enter these boats via “Add boat” – the text is no longer shown to crew.')}</Text>
        </Card>
      ) : null}
      {vessels.length === 0 ? (
        <Empty text={tr('Dodajte plovila na kojima trebate posadu. Uz svako plovilo upišite i uvjete (smještaj, prehrana) – ' +
          'posada ih vidi na oglasu i to joj je jedna od najvažnijih informacija.',
          'Add the boats you need crew for. With each boat enter the conditions (accommodation, food) – crew see them on the job and it is one of the most important details for them.')} />
      ) : vessels.map((v) => {
        const t = vesselTypeLabel(v.vessel_type);
        const line = vesselLine(v.vessel_type, v.length_m, v.guests);
        return (
          <Pressable key={v.id} onPress={() => setEditing(v)}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <IconText icon={t?.icon ?? 'boat:other'} iconColor={C.muted} size={11} bold>{t?.label.toUpperCase()}</IconText>
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, marginTop: 2 }}>{v.model || v.name}</Text>
                  {v.name && v.model ? <Text style={{ color: C.sky, fontSize: 13, fontWeight: '700' }}>„{v.name}"</Text> : null}
                </View>
                <IconText icon="pencil-outline" color={C.sky} size={12} bold>{tr('Uredi', 'Edit')}</IconText>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
                {v.length_m ? <IconText icon="ruler" size={12}>{String(Number(v.length_m)).replace('.', ',')} m</IconText> : null}
                {v.guests ? <IconText icon="account-multiple-outline" size={12}>{v.guests} {tr('gostiju', 'guests')}</IconText> : null}
                {v.cabins ? <IconText icon="door" size={12}>{v.cabins} {tr('kabina', 'cabins')}</IconText> : null}
                {v.year_built ? <IconText icon="calendar-outline" size={12}>{v.year_built}.</IconText> : null}
              </View>
              {v.home_marina ? <IconText icon="map-marker-outline" style={{ marginTop: 3 }}>{v.home_marina}</IconText> : null}
              <CondRow cabin={v.crew_cabin} food={v.food} allowance={v.food_allowance} />
            </Card>
          </Pressable>
        );
      })}

      <VesselForm
        visible={editing !== null}
        vessel={editing === 'new' ? null : editing}
        companyId={props.companyId}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
    </Screen>
  );
}

const num = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() && Number.isFinite(n) ? n : null; };

function VesselForm(props: {
  visible: boolean; vessel: Vessel | null; companyId: string; onClose: () => void; onSaved: () => void;
}) {
  const v = props.vessel;
  const [model, setModel] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<VesselType>('catamaran');
  const [place, setPlace] = useState('Split');
  const [marina, setMarina] = useState('');
  const [placeOpen, setPlaceOpen] = useState(false);
  const [length, setLength] = useState('');
  const [year, setYear] = useState('');
  const [guests, setGuests] = useState('');
  const [cabins, setCabins] = useState('');
  const [cabin, setCabin] = useState<CrewCabin>('private');
  const [food, setFood] = useState<Food>('provided');
  const [allowance, setAllowance] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const scrollRef = useRef<ScrollView>(null);
  const big = useBigFont();

  // napuni obrazac kad se otvori
  useEffect(() => {
    if (!props.visible) return;
    const p = v?.lat != null ? PLACES.find((x) => Math.abs(x.lat - v.lat!) < 0.001 && Math.abs(x.lng - v.lng!) < 0.001) : null;
    setModel(v?.model ?? '');
    setName(v?.name ?? '');
    setType(v?.vessel_type ?? 'catamaran');
    setPlace(p?.name ?? 'Split');
    setMarina(p && v?.home_marina.endsWith(`, ${p.name}`) ? v.home_marina.slice(0, -(p.name.length + 2)) : p ? '' : v?.home_marina ?? '');
    setLength(v?.length_m != null ? String(v.length_m).replace('.', ',') : '');
    setYear(v?.year_built != null ? String(v.year_built) : '');
    setGuests(v?.guests != null ? String(v.guests) : '');
    setCabins(v?.cabins != null ? String(v.cabins) : '');
    setCabin(v?.crew_cabin ?? 'private');
    setFood(v?.food ?? 'provided');
    setAllowance(v?.food_allowance != null ? String(Math.round(Number(v.food_allowance))) : '');
    setNotes(v?.notes ?? '');
  }, [props.visible, v]);

  async function save() {
    if (model.trim().length < 1) return Alert.alert(tr('Upišite model plovila', 'Enter the boat model'), tr('npr. Lagoon 42, Bavaria C45, Princess F45', 'e.g. Lagoon 42, Bavaria C45, Princess F45'));
    const p = PLACES.find((x) => x.name === place);
    const row = {
      company_id: props.companyId,
      model: model.trim(),
      name: name.trim(),
      vessel_type: type,
      home_marina: [marina.trim(), p?.name].filter(Boolean).join(', '),
      lat: p?.lat ?? null,
      lng: p?.lng ?? null,
      length_m: num(length),
      year_built: num(year) != null ? Math.round(num(year)!) : null,
      guests: num(guests) != null ? Math.round(num(guests)!) : null,
      cabins: num(cabins) != null ? Math.round(num(cabins)!) : null,
      crew_cabin: cabin,
      food,
      food_allowance: food === 'allowance' ? num(allowance) : null,
      notes: notes.trim(),
    };
    setBusy(true);
    const { error } = v
      ? await supabase.from('vessels').update(row).eq('id', v.id)
      : await supabase.from('vessels').insert(row);
    setBusy(false);
    if (error) return Alert.alert(tr('Plovilo nije spremljeno', 'Boat not saved'), errorText(error));
    toast(v ? tr('Plovilo spremljeno', 'Boat saved') : tr('Plovilo dodano u flotu', 'Boat added to the fleet'));
    props.onSaved();
  }

  function remove() {
    if (!v) return;
    Alert.alert(tr('Obrisati plovilo?', 'Delete boat?'), tr(`${vesselDisplay(v)} se briše iz flote. Postojeći oglasi ostaju, ali više nisu vezani uz plovilo.`, `${vesselDisplay(v)} is removed from the fleet. Existing jobs stay but are no longer linked to the boat.`), [
      { text: tr('Odustani', 'Cancel'), style: 'cancel' },
      {
        text: tr('Obriši', 'Delete'), style: 'destructive', onPress: async () => {
          const { error } = await supabase.from('vessels').delete().eq('id', v.id);
          if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
          props.onSaved();
        },
      },
    ]);
  }

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose}>
      {/* tipkovnica ne smije prekriti polje u koje se piše (npr. Napomena pri dnu) */}
      <KeyboardScroll scrollRef={scrollRef} outerStyle={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 120, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <Title>{v ? tr('Uredi plovilo', 'Edit boat') : tr('Novo plovilo', 'New boat')}</Title>

          <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginBottom: 8 }}>{tr('1. PLOVILO', '1. BOAT')}</Text>
          <Chips label={tr('Kategorija plovila', 'Boat category')} options={VESSEL_TYPES.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))} value={type} onChange={setType} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label={tr('Model (obavezno)', 'Model (required)')} value={model} onChangeText={setModel} maxLength={60} placeholder={tr('npr. Lagoon 42', 'e.g. Lagoon 42')} /></View>
            <View style={{ flex: 1 }}><Field label={tr('Ime plovila (neobavezno)', 'Boat name (optional)')} value={name} onChangeText={setName} maxLength={60} placeholder={tr('npr. Bella', 'e.g. Bella')} /></View>
          </View>
          <Text style={{ color: C.dim, fontSize: 11, marginTop: -4, marginBottom: 10 }}>
            {tr('Posada na oglasu vidi kategoriju, model i ime, npr. „Katamaran · Lagoon 42 · Bella”. Ime pomaže kad imate više plovila istog modela.', 'Crew see the category, model and name on the job, e.g. “Catamaran · Lagoon 42 · Bella”. The name helps when you have several boats of the same model.')}
          </Text>
          <PlaceField label={tr('Matična luka', 'Home port')} value={place} onPress={() => setPlaceOpen(true)} />
          <PlacePickerModal visible={placeOpen} value={place} onClose={() => setPlaceOpen(false)} onPick={(x) => { if (x !== 'gps') setPlace(x); }} />
          <Field label={tr('Marina (neobavezno)', 'Marina (optional)')} value={marina} onChangeText={setMarina} placeholder={tr('npr. ACI Marina', 'e.g. ACI Marina')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label={tr('Duljina (m)', 'Length (m)')} value={length} onChangeText={setLength} keyboardType="decimal-pad" placeholder="12,8" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Godina', 'Year')} value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} placeholder="2019" /></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label={tr('Broj gostiju', 'Guests')} value={guests} onChangeText={setGuests} keyboardType="number-pad" maxLength={3} placeholder="10" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Broj kabina', 'Cabins')} value={cabins} onChangeText={setCabins} keyboardType="number-pad" maxLength={3} placeholder="4" /></View>
          </View>

          <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginTop: 8, marginBottom: 8 }}>{tr('2. UVJETI ZA POSADU', '2. CREW CONDITIONS')}</Text>
          <Chips label={tr('Smještaj posade', 'Crew accommodation')} options={CREW_CABINS} value={cabin} onChange={setCabin} />
          <Chips label={tr('Prehrana', 'Food')} options={FOODS} value={food} onChange={setFood} />
          {food === 'allowance' ? (
            <Field label={tr('Džeparac za hranu (€ po danu, neobavezno)', 'Food allowance (€ per day, optional)')} value={allowance} onChangeText={setAllowance} keyboardType="number-pad" maxLength={4} placeholder="20" />
          ) : null}
          <Field
            label={tr('Napomena (neobavezno)', 'Note (optional)')} value={notes} onChangeText={setNotes} maxLength={300}
            placeholder={tr('npr. klima u kabini posade, pušenje zabranjeno', 'e.g. air conditioning in the crew cabin, no smoking')} multiline
            style={{ minHeight: 80, textAlignVertical: 'top' }}
            onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 350)}
          />
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 12 }}>
            {tr('Uvjeti se automatski prepišu u svaki oglas za ovo plovilo, a u oglasu ih možete promijeniti samo za taj posao.', 'The conditions are copied automatically into every job for this boat, and you can change them in a job for that job only.')}
          </Text>

          {/* kod uvećanih slova gumbi jedan ispod drugoga (Spremi gore, Obriši dolje) */}
          <View style={big ? { gap: 8 } : { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {!big ? (v ? <Btn title={tr('Obriši', 'Delete')} small variant="danger" onPress={remove} /> : <View />) : null}
            <BtnRow>
              <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={props.onClose} disabled={busy} />
              <Btn title={tr('Spremi u flotu', 'Save to fleet')} icon="content-save-outline" small onPress={save} loading={busy} />
            </BtnRow>
            {big && v ? <Btn title={tr('Obriši', 'Delete')} small variant="danger" onPress={remove} /> : null}
          </View>
      </KeyboardScroll>
    </Modal>
  );
}
