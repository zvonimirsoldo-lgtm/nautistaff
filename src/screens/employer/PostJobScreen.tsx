import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Chips, Field, Screen, Title, Toggle } from '../../components';
import { getMyLocation } from '../../location';
import { PLACES } from '../../places';
import { C } from '../../theme';
import { CATEGORIES, daysLabel, errorText, formatRange, isBaseJob, parseTs } from '../../utils';
import { employerNotice } from '../../notices';
import DatePickerModal from '../../datePicker';
import { GPS, PlaceField, PlacePickerModal } from '../../placePicker';
import { CREW_CABINS, CrewCabin, Food, FOODS, jobVesselType, splitVessel, VESSEL_TYPES, VesselType, vesselDisplay, vesselLine } from '../../vessel';
import { loadVessels, Vessel } from './FleetScreen';
import { IconName, IconText } from '../../icons';

const DAY_NAMES = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];
const MAX_MONTHS_AHEAD = 6;

// npr. "sub 14.3.2027."
function dateLabel(d: Date) {
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}.`;
}

// rok za prijave u minutama; 0 = do polaska
const DEADLINES = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1 sat' },
  { value: 120, label: '2 sata' },
  { value: 360, label: '6 sati' },
  { value: 1440, label: '24 sata' },
  { value: 4320, label: '3 dana' },
  { value: 10080, label: '7 dana' },
  { value: 20160, label: '14 dana' },
  { value: 43200, label: '30 dana' },
  { value: 0, label: 'Do polaska' },
];

// Podaci starog oglasa za "Objavi ponovno"
export type RepostData = {
  category: string; title: string; vessel: string; location_name: string;
  lat: number | null; lng: number | null; start_at: string; end_at: string;
  spots: number; pay_amount: number; pay_unit: string; licence: string; tips: boolean; is_live: boolean;
  vessel_id?: string | null; vessel_type?: string | null; vessel_length?: number | null; vessel_guests?: number | null;
  crew_cabin?: string | null; food?: string | null; food_allowance?: number | null; contact_id?: string | null;
  contract?: string | null; contract_months?: number | null; notes?: string | null;
};

type CompanyContact = { id: string; label: string; phone: string; is_main: boolean };
const MANUAL = 'manual';


// Iz starog oglasa izvuci mjesto s popisa (ili GPS) i detalj (marina / vez)
function placeFrom(r: RepostData): { place: string; gps: { lat: number; lng: number } | null; detail: string } {
  if (r.lat != null && r.lng != null) {
    const p = PLACES.find((x) => Math.abs(x.lat - r.lat!) < 0.001 && Math.abs(x.lng - r.lng!) < 0.001);
    if (p) {
      const suffix = `, ${p.name}`;
      const detail = r.location_name === p.name ? ''
        : r.location_name.endsWith(suffix) ? r.location_name.slice(0, -suffix.length) : r.location_name;
      return { place: p.name, gps: null, detail };
    }
    return { place: 'gps', gps: { lat: r.lat, lng: r.lng }, detail: r.location_name };
  }
  return { place: 'Split', gps: null, detail: r.location_name };
}

export default function PostJobScreen(props: { companyId: string; onPosted: () => void; prefill?: RepostData | null; vesselId?: string | null }) {
  const pre = props.prefill ?? null;
  const prePlace = pre ? placeFrom(pre) : null;
  const preStart = pre ? new Date(parseTs(pre.start_at)) : null;
  const preDays = pre ? Math.max(1, Math.round((parseTs(pre.end_at) - parseTs(pre.start_at)) / 86400000)) : 7;
  const pad = (n: number) => String(n).padStart(2, '0');

  const [category, setCategory] = useState(pre?.category ?? 'skipper');
  const [title, setTitle] = useState(pre?.title ?? '');
  // PLOVILO: iz flote (podaci i uvjeti se prepišu) ili ručni upis
  const [fleet, setFleet] = useState<Vessel[]>([]);
  const [vesselId, setVesselId] = useState<string>(pre?.vessel_id ?? MANUAL);
  const [vessel, setVessel] = useState(pre?.vessel ?? '');
  // ručni unos plovila: model i ime odvojeno (spremaju se kao "Model · Ime")
  const [mModel, setMModel] = useState(splitVessel(pre?.vessel).model);
  const [mName, setMName] = useState(splitVessel(pre?.vessel).name);
  const [vesselType, setVesselType] = useState<VesselType>(jobVesselType(pre?.vessel_type, pre?.vessel) ?? 'catamaran');
  const [vesselLength, setVesselLength] = useState<number | null>(pre?.vessel_length ?? null);
  const [vesselGuests, setVesselGuests] = useState<number | null>(pre?.vessel_guests ?? null);
  // UVJETI ZA POSADU
  const [cabin, setCabin] = useState<CrewCabin>((pre?.crew_cabin as CrewCabin) ?? 'private');
  const [food, setFood] = useState<Food>((pre?.food as Food) ?? 'provided');
  const [allowance, setAllowance] = useState(pre?.food_allowance != null ? String(Math.round(Number(pre.food_allowance))) : '');
  // KONTAKT za ovaj oglas
  const [contacts, setContacts] = useState<CompanyContact[]>([]);
  const [contactId, setContactId] = useState<string>(pre?.contact_id ?? '');
  const [place, setPlace] = useState(prePlace?.place ?? 'Split');   // ime mjesta iz popisa ili 'gps'
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(prePlace?.gps ?? null);
  const [location, setLocation] = useState(prePlace?.detail ?? '');   // detalj: marina / vez
  const [placeOpen, setPlaceOpen] = useState(false);
  // DAN POLASKA: danas, sutra ili datum iz kalendara (do 6 mjeseci unaprijed)
  const [dayMode, setDayMode] = useState<'today' | 'tomorrow' | 'pick'>('tomorrow');
  const [picked, setPicked] = useState<Date | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const maxDate = new Date(today0); maxDate.setMonth(maxDate.getMonth() + MAX_MONTHS_AHEAD);
  const startDay = (): Date | null => {
    if (dayMode === 'pick') return picked;
    const d = new Date(today0);
    if (dayMode === 'tomorrow') d.setDate(d.getDate() + 1);
    return d;
  };
  const [time, setTime] = useState(preStart ? `${pad(preStart.getHours())}:${pad(preStart.getMinutes())}` : '17:00');
  const [days, setDays] = useState(String(preDays));   // trajanje u danima (za kalendar i provjeru preklapanja)
  const [spots, setSpots] = useState(String(pre?.spots ?? 1));
  const [pay, setPay] = useState(pre ? String(Math.round(Number(pre.pay_amount))) : '');
  const [payUnit, setPayUnit] = useState(pre?.pay_unit ?? 'day');
  const [licence, setLicence] = useState(pre?.licence ?? '');
  const [tips, setTips] = useState(pre?.tips ?? true);
  const [isLive, setIsLive] = useState(pre?.is_live ?? true);
  const [deadline, setDeadline] = useState(120);
  // POSAO U BAZI (čistačica, serviser, tehničar, base manager): ugovor umjesto plovila i uvjeta
  const base = isBaseJob(category);
  const [contract, setContract] = useState<'fixed' | 'permanent'>(pre?.contract === 'permanent' ? 'permanent' : 'fixed');
  const [months, setMonths] = useState<number>(pre?.contract_months ?? 6);
  // trajanje: brzi odabir 3 / 6 / 9 mj. ili ručni upis (1-12)
  const [monthsManual, setMonthsManual] = useState(pre?.contract_months != null && ![3, 6, 9].includes(pre.contract_months));
  const [monthsText, setMonthsText] = useState(pre?.contract_months != null ? String(pre.contract_months) : '');
  // rok za prijave kod poslova u bazi: datum (do kraja tog dana)
  const [applyBy, setApplyBy] = useState<Date | null>(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 7); return d; });
  const [applyByOpen, setApplyByOpen] = useState(false);
  const applyByShown = (): Date | null => {
    const s = startDay();
    return applyBy && s && applyBy.getTime() > s.getTime() ? s : applyBy;
  };
  const [notes, setNotes] = useState(pre?.notes ?? '');
  // jedinica plaće mora odgovarati vrsti posla (u bazi: sat / mjesec; na moru: dan / tjedan / mjesec)
  useEffect(() => {
    if (base && payUnit !== 'hour' && payUnit !== 'month') setPayUnit('month');
    if (!base && payUnit === 'hour') setPayUnit('day');
    // razumne zadane vrijednosti (samo ako ih poslodavac nije sam mijenjao)
    if (base && time === '17:00') setTime('08:00');
    if (!base && time === '08:00') setTime('17:00');
  }, [base]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadVessels(props.companyId).then((list) => {
      setFleet(list);
      const keep = pre?.vessel_id && list.some((v) => v.id === pre.vessel_id);
      const chosen = props.vesselId ? list.find((v) => v.id === props.vesselId) : undefined;
      if (!pre && chosen) pickVessel(chosen);                  // "+ Oglas" za određeno plovilo (tablica flote na webu)
      else if (!pre && list.length) pickVessel(list[0]);      // novi oglas: prvo plovilo iz flote
      else if (pre && !keep) setVesselId(MANUAL);              // plovilo u međuvremenu obrisano
    });
    supabase.from('company_contacts').select('id, label, phone, is_main').eq('company_id', props.companyId)
      .order('is_main', { ascending: false }).order('created_at')
      .then(({ data }) => {
        const list = (data ?? []) as CompanyContact[];
        setContacts(list);
        setContactId((cur) => (cur && list.some((c) => c.id === cur) ? cur : list[0]?.id ?? ''));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.companyId]);

  // odabir plovila iz flote: prepiši podatke i uvjete (mogu se promijeniti za ovaj oglas)
  function pickVessel(v: Vessel) {
    setVesselId(v.id);
    setVessel(vesselDisplay(v));
    setVesselType(v.vessel_type);
    setVesselLength(v.length_m);
    setVesselGuests(v.guests);
    if (v.crew_cabin) setCabin(v.crew_cabin);
    if (v.food) setFood(v.food);
    setAllowance(v.food_allowance != null ? String(Math.round(Number(v.food_allowance))) : '');
    const p = v.lat != null ? PLACES.find((x) => Math.abs(x.lat - v.lat!) < 0.001 && Math.abs(x.lng - v.lng!) < 0.001) : null;
    if (p) {
      setPlace(p.name);
      const suffix = `, ${p.name}`;
      setLocation(v.home_marina.endsWith(suffix) ? v.home_marina.slice(0, -suffix.length) : '');
    }
  }

  function pickManual() {
    setVesselId(MANUAL);
    setVessel('');
    setMModel('');
    setMName('');
    setVesselLength(null);
    setVesselGuests(null);
  }

  async function post() {
    const m = time.trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (title.trim().length < 3) return Alert.alert('Upišite naslov oglasa (barem 3 znaka).');
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return Alert.alert('Vrijeme polaska upišite kao npr. 17:00');
    const payNum = Number(pay.replace(',', '.'));
    if (!(payNum > 0)) return Alert.alert('Upišite plaću kao broj, npr. 180');
    const spotsNum = Math.max(1, Math.min(50, parseInt(spots, 10) || 1));

    const sd = startDay();
    if (!sd) return Alert.alert('Odaberite datum polaska u kalendaru.');
    const start = new Date(sd);
    start.setHours(Number(m[1]), Number(m[2]), 0, 0);
    const daysNum = parseInt(days, 10);
    if (base && contract === 'fixed' && !(months >= 1 && months <= 12)) return Alert.alert('Trajanje ugovora upišite kao broj mjeseci (1–12).');
    if (!base && !(daysNum >= 1 && daysNum <= 365)) return Alert.alert('Trajanje upišite kao broj dana (1–365).');
    const end = new Date(start);
    if (!base) end.setDate(end.getDate() + daysNum);
    else if (contract === 'fixed') end.setMonth(end.getMonth() + months);
    else end.setDate(end.getDate() + 365);      // neodređeno: za kalendar i preklapanja računa se godina dana
    if (start.getTime() < Date.now()) return Alert.alert('Polazak je u prošlosti. Odaberite kasnije vrijeme.');
    // "Do polaska" = prijave otvorene sve do trenutka polaska (baza ionako skraćuje rok do polaska)
    let expires = deadline === 0 ? new Date(start) : new Date(Date.now() + deadline * 60 * 1000);
    if (base) {
      if (!applyBy) return Alert.alert('Odaberite datum do kojega se primaju prijave.');
      expires = new Date(applyBy); expires.setHours(23, 59, 0, 0);
      if (expires.getTime() > start.getTime()) expires = new Date(start);       // nikad nakon početka rada
      if (expires.getTime() <= Date.now()) return Alert.alert('Rok za prijave je prošao. Odaberite kasniji datum.');
    }

    const p = PLACES.find((x) => x.name === place);
    const coords = place === 'gps' ? gps : p ? { lat: p.lat, lng: p.lng } : null;
    if (place === 'gps' && !gps) return Alert.alert('Lokacija nije dostupna. Odaberite mjesto s popisa.');
    const placeName = place === 'gps' ? (location.trim() || 'Moja lokacija') : [location.trim(), place].filter(Boolean).join(', ');

    setBusy(true);
    const { error } = await supabase.from('jobs').insert({
      company_id: props.companyId,
      category,
      title: title.trim(),
      ...(base ? {
        // posao u bazi: bez plovila i uvjeta za posadu
        vessel: '', vessel_id: null, vessel_type: null, vessel_length: null, vessel_guests: null,
        crew_cabin: null, food: null, food_allowance: null,
        contract, contract_months: contract === 'fixed' ? months : null, notes: notes.trim(),
      } : {
        vessel: ((vesselId === MANUAL ? vesselDisplay({ model: mModel, name: mName }) : vessel.trim()) || VESSEL_TYPES.find((t) => t.value === vesselType)?.hr || '').slice(0, 80),
        vessel_id: vesselId === MANUAL ? null : vesselId,
        vessel_type: vesselType,
        vessel_length: vesselId === MANUAL ? null : vesselLength,
        vessel_guests: vesselId === MANUAL ? null : vesselGuests,
        crew_cabin: cabin,
        food,
        food_allowance: food === 'allowance' && Number(allowance) > 0 ? Number(allowance) : null,
        contract: null, contract_months: null, notes: '',
      }),
      contact_id: contactId || null,
      location_name: placeName,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      duration: base ? (contract === 'fixed' ? `${months} mj.` : 'neodređeno') : daysLabel(daysNum, 'hr'),
      licence: licence.trim(),
      spots: spotsNum,
      pay_amount: payNum,
      pay_unit: payUnit,
      tips: base ? false : tips,
      is_live: isLive,
      expires_at: expires.toISOString(),
    });
    setBusy(false);
    if (error) return Alert.alert('Objava nije uspjela', errorText(error));
    setTitle('');
    setPay('');
    props.onPosted();
  }

  return (
    <Screen>
      <Title icon={pre ? 'repeat' : 'plus-circle-outline'}>{pre ? 'Ponovna objava' : 'Nova ponuda'}</Title>
      {pre ? (
        <Text style={{ color: C.sky, fontSize: 12, marginBottom: 12 }}>
          Podaci su preuzeti iz oglasa „{pre.title}". Odaberite novi dan polaska i provjerite ostalo.
        </Text>
      ) : null}
      <Chips label="Zanimanje" options={CATEGORIES.map((c) => ({ value: c.id, label: c.name }))} value={category} onChange={setCategory} />
      <Field label="Naslov oglasa" value={title} onChangeText={setTitle} maxLength={80} placeholder={base ? 'npr. Tehničar u charter bazi, sezona 2027' : 'npr. Skiper za tjedni čarter, hitno'} />
      {base ? (
        <>
          <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginTop: 4, marginBottom: 8 }}>RAD U BAZI · UGOVOR</Text>
          <Chips label="Vrsta ugovora" value={contract} onChange={setContract}
            options={[{ value: 'fixed', label: 'Na određeno', icon: 'calendar-range' as IconName }, { value: 'permanent', label: 'Na neodređeno', icon: 'infinity' as IconName }]} />
          {contract === 'fixed' ? (
            <>
              <Chips label="Trajanje ugovora" value={monthsManual ? 0 : months}
                onChange={(v) => { if (v === 0) { setMonthsManual(true); setMonthsText(''); } else { setMonthsManual(false); setMonths(v); } }}
                options={[{ value: 3, label: '3 mj.' }, { value: 6, label: '6 mj.' }, { value: 9, label: '9 mj.' }, { value: 0, label: 'Upiši ručno', icon: 'pencil-outline' as IconName }]} />
              {monthsManual ? (
                <Field label="Broj mjeseci (1–12)" value={monthsText} keyboardType="number-pad" maxLength={2} placeholder="npr. 4"
                  onChangeText={(v) => { const d = v.replace(/[^0-9]/g, ''); setMonthsText(d); setMonths(parseInt(d, 10) || 0); }} />
              ) : null}
            </>
          ) : null}
          <Field
            label="Napomena / opis posla (neobavezno)" value={notes} onChangeText={setNotes} maxLength={1000} multiline
            placeholder="npr. radno vrijeme 7–15, rad subotom u sezoni, potrebno iskustvo s Volvo Penta motorima…"
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
        </>
      ) : (
      <>
      <Chips
        label="Plovilo"
        options={[...fleet.map((v) => ({ value: v.id, label: vesselDisplay(v), icon: VESSEL_TYPES.find((t) => t.value === v.vessel_type)?.icon ?? ('boat:sailboat' as IconName) })),
          { value: MANUAL, label: fleet.length ? 'Drugo plovilo' : 'Upiši plovilo', icon: 'pencil-outline' as IconName }]}
        value={vesselId}
        onChange={(id) => { if (id === MANUAL) pickManual(); else { const v = fleet.find((x) => x.id === id); if (v) pickVessel(v); } }}
      />
      {vesselId === MANUAL ? (
        <>
          <Chips label="Kategorija plovila" options={VESSEL_TYPES.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))} value={vesselType} onChange={setVesselType} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label="Model (neobavezno)" value={mModel} onChangeText={setMModel} maxLength={40} placeholder="npr. Bavaria 46" /></View>
            <View style={{ flex: 1 }}><Field label="Ime plovila (neobavezno)" value={mName} onChangeText={setMName} maxLength={30} placeholder="npr. Mare" /></View>
          </View>
          {fleet.length === 0 ? (
            <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>
              Savjet: plovila s uvjetima jednom unesite u karticu „Flota", pa ih ovdje samo odaberete.
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={{ color: C.muted, fontSize: 12, marginTop: -4, marginBottom: 10 }}>
          {vesselLine(vesselType, vesselLength, vesselGuests) || vessel}
        </Text>
      )}

      <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginTop: 4, marginBottom: 8 }}>UVJETI ZA POSADU (vidljivi na oglasu)</Text>
      <Chips label="Smještaj posade" options={CREW_CABINS} value={cabin} onChange={setCabin} />
      <Chips label="Prehrana" options={FOODS} value={food} onChange={setFood} />
      {food === 'allowance' ? (
        <Field label="Džeparac za hranu (€ po danu, neobavezno)" value={allowance} onChangeText={setAllowance} keyboardType="number-pad" maxLength={4} placeholder="20" />
      ) : null}
      </>
      )}
      <PlaceField label="Mjesto (za obavijesti posadi u krugu 30 km)" value={place} onPress={() => setPlaceOpen(true)} />
      <PlacePickerModal
        visible={placeOpen}
        value={place}
        onClose={() => setPlaceOpen(false)}
        onPick={async (v) => {
          setPlace(v);
          if (v === GPS && !gps) {
            const l = await getMyLocation();
            if (l) setGps(l);
            else Alert.alert('Lokacija nije dopuštena', 'Odaberite mjesto s popisa.');
          }
        }}
      />
      <Field label="Marina / vez (neobavezno)" value={location} onChangeText={setLocation} placeholder="npr. ACI Marina, vez B12" />
      <Chips
        label={base ? 'Početak rada' : 'Dan polaska'}
        options={[
          { value: 'today', label: 'Danas' },
          { value: 'tomorrow', label: 'Sutra' },
          { value: 'pick', label: dayMode === 'pick' && picked ? dateLabel(picked) : 'Odaberi datum', icon: 'calendar-month-outline' as IconName },
        ]}
        value={dayMode}
        onChange={(v) => {
          if (v === 'pick') setPickerOpen(true);
          else setDayMode(v);
        }}
      />
      <DatePickerModal
        visible={pickerOpen}
        value={picked}
        min={today0}
        max={maxDate}
        title={base ? 'Početak rada (do 6 mjeseci unaprijed)' : 'Datum polaska (do 6 mjeseci unaprijed)'}
        onPick={(d) => { setPicked(d); setDayMode('pick'); }}
        onClose={() => setPickerOpen(false)}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label={base ? 'Sat početka' : 'Sat polaska'} value={time} onChangeText={setTime} placeholder={base ? '08:00' : '17:00'} /></View>
        {!base ? <View style={{ flex: 1 }}><Field label="Trajanje (dana)" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={3} placeholder="7" /></View> : null}
        <View style={{ flex: 1 }}><Field label="Broj osoba" value={spots} onChangeText={setSpots} keyboardType="number-pad" /></View>
      </View>
      {base ? (
        startDay() ? (
          <IconText icon="calendar-range" color={C.sky} size={12} style={{ marginTop: -4, marginBottom: 10 }}>
            {(() => {
              const s = startDay()!; const e = new Date(s); e.setMonth(e.getMonth() + months);
              return contract === 'fixed'
                ? (months >= 1 && months <= 12 ? `${dateLabel(s)} → ${dateLabel(e)} (${months} mj.)` : `od ${dateLabel(s)}`)
                : `od ${dateLabel(s)} · na neodređeno`;
            })()}
          </IconText>
        ) : null
      ) : <PeriodPreview start={startDay()} time={time} days={days} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label={base ? 'Bruto plaća (€)' : 'Plaća (€)'} value={pay} onChangeText={setPay} keyboardType="decimal-pad" placeholder={base ? (payUnit === 'hour' ? '9' : '1500') : '180'} /></View>
        <View style={{ flex: 1.4 }}>
          <Chips label="Po" value={payUnit} onChange={setPayUnit}
            options={base
              ? [{ value: 'month', label: 'mjesecu' }, { value: 'hour', label: 'satu' }]
              : [{ value: 'day', label: 'danu' }, { value: 'week', label: 'tjednu' }, { value: 'month', label: 'mjesecu' }]} />
        </View>
      </View>
      <Field label="Tražene licence / uvjeti (neobavezno)" value={licence} onChangeText={setLicence} placeholder={base ? 'npr. vozačka B, iskustvo s motorima, engleski' : 'npr. voditelj brodice, engleski B2'} />
      {contacts.length ? (
        <Chips
          label="Kontakt za ovaj oglas (vidi ga samo prihvaćeni kandidat)"
          options={contacts.map((c) => ({ value: c.id, label: `${c.label || 'Kontakt'} · ${c.phone}`, icon: (c.is_main ? 'star' : 'phone-outline') as IconName }))}
          value={contactId}
          onChange={setContactId}
        />
      ) : (
        <Text style={{ color: C.amberLight, fontSize: 12, marginBottom: 10 }}>
          Nemate upisan kontakt broj. Dodajte ga u kartici „Tvrtka" → Uredi profil, da vas prihvaćeni kandidat može nazvati.
        </Text>
      )}
      {base ? (
        <>
          <Chips label="Prijave se primaju do" value="d" onChange={() => setApplyByOpen(true)}
            options={[{ value: 'd', label: applyByShown() ? dateLabel(applyByShown()!) : 'Odaberi datum', icon: 'calendar-month-outline' as IconName }]} />
          {applyBy && startDay() && applyBy.getTime() > startDay()!.getTime() ? (
            <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>Rok ne može biti nakon početka rada, pa vrijedi do {dateLabel(startDay()!)}</Text>
          ) : null}
          <DatePickerModal
            visible={applyByOpen}
            value={applyBy}
            min={today0}
            max={startDay() ?? maxDate}
            title="Prijave se primaju do (uključivo)"
            onPick={(d) => setApplyBy(d)}
            onClose={() => setApplyByOpen(false)}
          />
        </>
      ) : (
        <>
          <Chips label="Rok za prijave (odbrojavanje)" options={DEADLINES} value={deadline} onChange={setDeadline} />
          <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>
            Rok za prijave nikad nije kasniji od polaska. Kandidata možete prihvatiti i nakon roka, sve do polaska.
          </Text>
        </>
      )}

      {!base ? <Toggle label="Uz plaću idu napojnice" icon="hand-coin-outline" value={tips} onChange={setTips} /> : null}
      <Toggle label="Hitna ponuda (LIVE oznaka)" icon="lightning-bolt" value={isLive} onChange={setIsLive} />

      <View style={{ marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card }}>
        <IconText icon="scale-balance" iconColor={C.muted} size={11}>{employerNotice()}</IconText>
      </View>
      <Btn title="OBJAVI PONUDU" icon="send" onPress={post} loading={busy} style={{ marginTop: 10 }} />
      <Text style={{ color: C.dim, fontSize: 11, marginTop: 8 }}>
        Ponuda se odmah pojavljuje u aplikaciji, a posada u krugu 30 km koja radi to zanimanje dobiva push obavijest.
      </Text>
    </Screen>
  );
}

// Prikaz razdoblja posla dok poslodavac ispunjava obrazac, npr. "sub 29.11. 17:00 → sub 6.12. 17:00"
function PeriodPreview(props: { start: Date | null; time: string; days: string }) {
  const m = props.time.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  const n = parseInt(props.days, 10);
  if (!props.start || !m || !(n >= 1 && n <= 365)) return null;
  const start = new Date(props.start);
  start.setHours(Number(m[1]), Number(m[2]), 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + n);
  return (
    <IconText icon="calendar-range" color={C.sky} size={12} style={{ marginTop: -4, marginBottom: 10 }}>
      Razdoblje posla: {formatRange(start.toISOString(), end.toISOString())}
    </IconText>
  );
}
