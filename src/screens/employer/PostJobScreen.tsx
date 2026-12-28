import React, { useEffect, useRef, useState } from 'react';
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
import { tr } from '../../i18n';
import { contactLabel } from '../../contact';
import { asReqs, LangReq, LangReqEditor } from '../../languages';
import DatePickerModal from '../../datePicker';
import { GPS, PlaceField, PlacePickerModal } from '../../placePicker';
import { CREW_CABINS, CrewCabin, Food, FOODS, jobVesselType, splitVessel, VESSEL_TYPES, VesselType, vesselDisplay, vesselLine } from '../../vessel';
import { loadVessels, Vessel } from './FleetScreen';
import { IconName, IconText } from '../../icons';

const DAY_NAMES = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];
const DAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_MONTHS_AHEAD = 6;

// npr. "sub 14.3.2027."
function dateLabel(d: Date) {
  return tr(`${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}.`, `${DAY_NAMES_EN[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`);
}

// rok za prijave u minutama; 0 = do polaska
const DEADLINES = () => [
  { value: 30, label: '30 min' },
  { value: 60, label: tr('1 sat', '1 hour') },
  { value: 120, label: tr('2 sata', '2 hours') },
  { value: 360, label: tr('6 sati', '6 hours') },
  { value: 1440, label: tr('24 sata', '24 hours') },
  { value: 4320, label: tr('3 dana', '3 days') },
  { value: 10080, label: tr('7 dana', '7 days') },
  { value: 20160, label: tr('14 dana', '14 days') },
  { value: 43200, label: tr('30 dana', '30 days') },
  { value: 0, label: tr('Do polaska', 'Until departure') },
];

// Podaci starog oglasa za "Objavi ponovno"
export type RepostData = {
  category: string; title: string; vessel: string; location_name: string;
  lat: number | null; lng: number | null; start_at: string; end_at: string;
  spots: number; pay_amount: number; pay_unit: string; licence: string; tips: boolean; is_live: boolean;
  vessel_id?: string | null; vessel_type?: string | null; vessel_length?: number | null; vessel_guests?: number | null;
  crew_cabin?: string | null; food?: string | null; food_allowance?: number | null; contact_id?: string | null;
  contract?: string | null; contract_months?: number | null; notes?: string | null;
  lang_req?: unknown;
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

// edit: UREĐIVANJE objavljenog (aktivnog) oglasa (v2.47) – isti obrazac, sprema se izmjena umjesto novog oglasa
export type EditInfo = { id: string; filled: number; expires_at: string; accepted: number };

export default function PostJobScreen(props: { companyId: string; onPosted: (edited?: boolean) => void; prefill?: RepostData | null; vesselId?: string | null; edit?: EditInfo | null; onCancel?: () => void }) {
  const pre = props.prefill ?? null;
  const edit = props.edit && pre ? props.edit : null;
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
  const [dayMode, setDayMode] = useState<'today' | 'tomorrow' | 'pick'>(edit ? 'pick' : 'tomorrow');
  // uređivanje: zadržava se postojeći datum polaska
  const [picked, setPicked] = useState<Date | null>(() => { if (!edit || !preStart) return null; const d = new Date(preStart); d.setHours(0, 0, 0, 0); return d; });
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
  const [langReq, setLangReq] = useState<LangReq[]>(asReqs(pre?.lang_req));
  const [payUnit, setPayUnit] = useState(pre?.pay_unit ?? 'day');
  const [licence, setLicence] = useState(pre?.licence ?? '');
  const [tips, setTips] = useState(pre?.tips ?? true);
  const [isLive, setIsLive] = useState(pre?.is_live ?? true);
  // uređivanje: -1 = rok ostaje isti
  const [deadline, setDeadline] = useState(edit ? -1 : 120);
  // POSAO U BAZI (čistačica, serviser, tehničar, base manager): ugovor umjesto plovila i uvjeta
  const base = isBaseJob(category);
  const [contract, setContract] = useState<'fixed' | 'permanent'>(pre?.contract === 'permanent' ? 'permanent' : 'fixed');
  const [months, setMonths] = useState<number>(pre?.contract_months ?? 6);
  // trajanje: brzi odabir 3 / 6 / 9 mj. ili ručni upis (1-12)
  const [monthsManual, setMonthsManual] = useState(pre?.contract_months != null && ![3, 6, 9].includes(pre.contract_months));
  const [monthsText, setMonthsText] = useState(pre?.contract_months != null ? String(pre.contract_months) : '');
  // rok za prijave kod poslova u bazi: datum (do kraja tog dana)
  const [applyBy, setApplyBy] = useState<Date | null>(() => {
    const d = edit ? new Date(parseTs(edit.expires_at)) : new Date();
    d.setHours(0, 0, 0, 0);
    if (!edit) d.setDate(d.getDate() + 7);
    return d;
  });
  const [applyByOpen, setApplyByOpen] = useState(false);
  const applyByShown = (): Date | null => {
    const s = startDay();
    return applyBy && s && applyBy.getTime() > s.getTime() ? s : applyBy;
  };
  const [notes, setNotes] = useState(pre?.notes ?? '');
  // jedinica plaće mora odgovarati vrsti posla (u bazi: sat / mjesec; na moru: dan / tjedan / mjesec)
  const firstBase = useRef(true);
  useEffect(() => {
    const first = firstBase.current; firstBase.current = false;
    if (first && pre) return;      // ponovna objava / uređivanje: zadrži preuzete podatke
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
    if (title.trim().length < 3) return Alert.alert(tr('Upišite naslov oglasa (barem 3 znaka).', 'Enter a job title (at least 3 characters).'));
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return Alert.alert(tr('Vrijeme polaska upišite kao npr. 17:00', 'Enter the departure time like 17:00'));
    const payNum = Number(pay.replace(',', '.'));
    if (!(payNum > 0)) return Alert.alert(tr('Upišite plaću kao broj, npr. 180', 'Enter the pay as a number, e.g. 180'));
    const spotsNum = Math.max(1, Math.min(50, parseInt(spots, 10) || 1));

    const sd = startDay();
    if (!sd) return Alert.alert(tr('Odaberite datum polaska u kalendaru.', 'Choose the departure date in the calendar.'));
    const start = new Date(sd);
    start.setHours(Number(m[1]), Number(m[2]), 0, 0);
    const daysNum = parseInt(days, 10);
    if (base && contract === 'fixed' && !(months >= 1 && months <= 12)) return Alert.alert(tr('Trajanje ugovora upišite kao broj mjeseci (1–12).', 'Enter the contract length as a number of months (1–12).'));
    if (!base && !(daysNum >= 1 && daysNum <= 365)) return Alert.alert(tr('Trajanje upišite kao broj dana (1–365).', 'Enter the duration as a number of days (1–365).'));
    const end = new Date(start);
    if (!base) end.setDate(end.getDate() + daysNum);
    else if (contract === 'fixed') end.setMonth(end.getMonth() + months);
    else end.setDate(end.getDate() + 365);      // neodređeno: za kalendar i preklapanja računa se godina dana
    const sameDates = !!edit && !!pre && start.getTime() === parseTs(pre.start_at) && end.getTime() === parseTs(pre.end_at);
    if (edit && edit.accepted > 0 && !sameDates) return Alert.alert(tr('Datum se ne može mijenjati', 'The date cannot be changed'), tr('Netko je već prihvaćen za ovaj posao, pa datum i trajanje ostaju isti. Za novi termin završite oglas i objavite novi.', 'Someone has already been accepted for this job, so the date and duration stay the same. For a new date, finish the job and post a new one.'));
    if (edit && spotsNum < edit.filled) return Alert.alert(tr('Broj osoba', 'Number of people'), tr(`Broj osoba ne može biti manji od broja već prihvaćenih (${edit.filled}).`, `The number of people cannot be lower than those already accepted (${edit.filled}).`));
    if (!sameDates && start.getTime() < Date.now()) return Alert.alert(tr('Polazak je u prošlosti. Odaberite kasnije vrijeme.', 'The departure is in the past. Choose a later time.'));
    // "Do polaska" = prijave otvorene sve do trenutka polaska (baza ionako skraćuje rok do polaska)
    let expires = deadline === 0 ? new Date(start) : new Date(Date.now() + deadline * 60 * 1000);
    // uređivanje: novi rok samo ako je promijenjen (null = ostaje isti)
    let newExpires: Date | null = null;
    if (edit && !base && deadline !== -1) newExpires = expires;
    if (base) {
      if (!applyBy) return Alert.alert(tr('Odaberite datum do kojega se primaju prijave.', 'Choose the date until which applications are accepted.'));
      expires = new Date(applyBy); expires.setHours(23, 59, 0, 0);
      if (expires.getTime() > start.getTime()) expires = new Date(start);       // nikad nakon početka rada
      const oldExp = edit ? new Date(parseTs(edit.expires_at)) : null;
      const unchanged = !!oldExp && oldExp.getFullYear() === applyBy.getFullYear() && oldExp.getMonth() === applyBy.getMonth() && oldExp.getDate() === applyBy.getDate();
      if (!unchanged && expires.getTime() <= Date.now()) return Alert.alert(tr('Rok za prijave je prošao. Odaberite kasniji datum.', 'The application deadline has passed. Choose a later date.'));
      if (edit && !unchanged) newExpires = expires;
    }

    const p = PLACES.find((x) => x.name === place);
    const coords = place === 'gps' ? gps : p ? { lat: p.lat, lng: p.lng } : null;
    if (place === 'gps' && !gps) return Alert.alert(tr('Lokacija nije dostupna. Odaberite mjesto s popisa.', 'Location not available. Choose a place from the list.'));
    const placeName = place === 'gps' ? (location.trim() || 'Moja lokacija') : [location.trim(), place].filter(Boolean).join(', ');

    setBusy(true);
    const row = {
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
      ...(langReq.length ? { lang_req: langReq } : {}),
      spots: spotsNum,
      pay_amount: payNum,
      pay_unit: payUnit,
      tips: base ? false : tips,
      is_live: isLive,
    };
    if (edit) {
      // rok za prijave ostaje isti (baza ga sama skrati ako je novi polazak raniji); datumi se šalju samo ako su promijenjeni
      const upd: Record<string, unknown> = { ...row };
      if (sameDates) { delete upd.start_at; delete upd.end_at; delete upd.duration; }
      if (!langReq.length) upd.lang_req = [];
      const { error } = await supabase.from('jobs').update(upd).eq('id', edit.id);
      if (error) { setBusy(false); return Alert.alert(tr('Izmjena nije spremljena', 'Changes not saved'), errorText(error)); }
      if (newExpires) {
        const r = await supabase.rpc('set_job_deadline', { p_job: edit.id, p_expires: newExpires.toISOString() });
        if (r.error) { setBusy(false); return Alert.alert(tr('Rok za prijave nije promijenjen', 'Deadline not changed'), errorText(r.error)); }
      }
      await supabase.rpc('notify_job_edited', { p_job: edit.id });   // prijavljeni dobiju obavijest
      setBusy(false);
      props.onPosted(true);
      return;
    }
    const { error } = await supabase.from('jobs').insert({ ...row, company_id: props.companyId, expires_at: expires.toISOString() });
    setBusy(false);
    if (error) return Alert.alert(tr('Objava nije uspjela', 'Posting failed'), errorText(error));
    setTitle('');
    setPay('');
    props.onPosted();
  }

  return (
    <Screen>
      <Title icon={edit ? 'pencil-outline' : pre ? 'repeat' : 'plus-circle-outline'}>{edit ? tr('Uredi oglas', 'Edit job') : pre ? tr('Ponovna objava', 'Repost') : tr('Nova ponuda', 'New job')}</Title>
      {edit ? (
        <Text style={{ color: C.sky, fontSize: 12, marginBottom: 12 }}>
          {edit.accepted > 0
            ? tr('Netko je već prihvaćen, pa datum i trajanje ostaju isti. Ostalo možete mijenjati.', 'Someone has already been accepted, so the date and duration stay the same. You can change the rest.')
            : tr('Promijenite što treba i spremite. Posada koja se već prijavila dobit će obavijest o izmjeni.', 'Change what you need and save. Crew who have already applied will be notified of the change.')}
        </Text>
      ) : pre ? (
        <Text style={{ color: C.sky, fontSize: 12, marginBottom: 12 }}>
          {tr(`Podaci su preuzeti iz oglasa „${pre.title}". Odaberite novi dan polaska i provjerite ostalo.`, `Details copied from the job “${pre.title}”. Choose a new departure day and check the rest.`)}
        </Text>
      ) : null}
      <Chips label={tr('Zanimanje', 'Occupation')} options={CATEGORIES.map((c) => ({ value: c.id, label: c.name }))} value={category} onChange={setCategory} />
      <Field label={tr('Naslov oglasa', 'Job title')} value={title} onChangeText={setTitle} maxLength={80} placeholder={base ? tr('npr. Tehničar u charter bazi, sezona 2027', 'e.g. Technician at a charter base, 2027 season') : tr('npr. Skiper za tjedni čarter, hitno', 'e.g. Skipper for a weekly charter, urgent')} />
      {base ? (
        <>
          <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginTop: 4, marginBottom: 8 }}>{tr('RAD U BAZI · UGOVOR', 'BASE JOB · CONTRACT')}</Text>
          <Chips label={tr('Vrsta ugovora', 'Contract type')} value={contract} onChange={setContract}
            options={[{ value: 'fixed', label: tr('Na određeno', 'Fixed-term'), icon: 'calendar-range' as IconName }, { value: 'permanent', label: tr('Na neodređeno', 'Permanent'), icon: 'infinity' as IconName }]} />
          {contract === 'fixed' ? (
            <>
              <Chips label={tr('Trajanje ugovora', 'Contract length')} value={monthsManual ? 0 : months}
                onChange={(v) => { if (v === 0) { setMonthsManual(true); setMonthsText(''); } else { setMonthsManual(false); setMonths(v); } }}
                options={[{ value: 3, label: tr('3 mj.', '3 mo.') }, { value: 6, label: tr('6 mj.', '6 mo.') }, { value: 9, label: tr('9 mj.', '9 mo.') }, { value: 0, label: tr('Upiši ručno', 'Enter manually'), icon: 'pencil-outline' as IconName }]} />
              {monthsManual ? (
                <Field label={tr('Broj mjeseci (1–12)', 'Number of months (1–12)')} value={monthsText} keyboardType="number-pad" maxLength={2} placeholder={tr('npr. 4', 'e.g. 4')}
                  onChangeText={(v) => { const d = v.replace(/[^0-9]/g, ''); setMonthsText(d); setMonths(parseInt(d, 10) || 0); }} />
              ) : null}
            </>
          ) : null}
          <Field
            label={tr('Napomena / opis posla (neobavezno)', 'Note / job description (optional)')} value={notes} onChangeText={setNotes} maxLength={1000} multiline
            placeholder={tr('npr. radno vrijeme 7–15, rad subotom u sezoni, potrebno iskustvo s Volvo Penta motorima…', 'e.g. working hours 7–15, Saturdays in season, experience with Volvo Penta engines…')}
            style={{ minHeight: 110, textAlignVertical: 'top' }}
          />
        </>
      ) : (
      <>
      <Chips
        label={tr('Plovilo', 'Boat')}
        options={[...fleet.map((v) => ({ value: v.id, label: vesselDisplay(v), icon: VESSEL_TYPES.find((t) => t.value === v.vessel_type)?.icon ?? ('boat:sailboat' as IconName) })),
          { value: MANUAL, label: fleet.length ? tr('Drugo plovilo', 'Other boat') : tr('Upiši plovilo', 'Enter boat'), icon: 'pencil-outline' as IconName }]}
        value={vesselId}
        onChange={(id) => { if (id === MANUAL) pickManual(); else { const v = fleet.find((x) => x.id === id); if (v) pickVessel(v); } }}
      />
      {vesselId === MANUAL ? (
        <>
          <Chips label={tr('Kategorija plovila', 'Boat category')} options={VESSEL_TYPES.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))} value={vesselType} onChange={setVesselType} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field label={tr('Model (neobavezno)', 'Model (optional)')} value={mModel} onChangeText={setMModel} maxLength={40} placeholder={tr('npr. Bavaria 46', 'e.g. Bavaria 46')} /></View>
            <View style={{ flex: 1 }}><Field label={tr('Ime plovila (neobavezno)', 'Boat name (optional)')} value={mName} onChangeText={setMName} maxLength={30} placeholder={tr('npr. Mare', 'e.g. Mare')} /></View>
          </View>
          {fleet.length === 0 ? (
            <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>
              {tr('Savjet: plovila s uvjetima jednom unesite u karticu „Flota", pa ih ovdje samo odaberete.', 'Tip: enter your boats with conditions once in the “Fleet” tab, then just pick them here.')}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={{ color: C.muted, fontSize: 12, marginTop: -4, marginBottom: 10 }}>
          {vesselLine(vesselType, vesselLength, vesselGuests) || vessel}
        </Text>
      )}

      <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800', marginTop: 4, marginBottom: 8 }}>{tr('UVJETI ZA POSADU (vidljivi na oglasu)', 'CREW CONDITIONS (shown on the job)')}</Text>
      <Chips label={tr('Smještaj posade', 'Crew accommodation')} options={CREW_CABINS} value={cabin} onChange={setCabin} />
      <Chips label={tr('Prehrana', 'Food')} options={FOODS} value={food} onChange={setFood} />
      {food === 'allowance' ? (
        <Field label={tr('Džeparac za hranu (€ po danu, neobavezno)', 'Food allowance (€ per day, optional)')} value={allowance} onChangeText={setAllowance} keyboardType="number-pad" maxLength={4} placeholder="20" />
      ) : null}
      </>
      )}
      <PlaceField label={tr('Mjesto (za obavijesti posadi u krugu 30 km)', 'Place (for notifying crew within 30 km)')} value={place} onPress={() => setPlaceOpen(true)} />
      <PlacePickerModal
        visible={placeOpen}
        value={place}
        onClose={() => setPlaceOpen(false)}
        onPick={async (v) => {
          setPlace(v);
          if (v === GPS && !gps) {
            const l = await getMyLocation();
            if (l) setGps(l);
            else Alert.alert(tr('Lokacija nije dopuštena', 'Location not allowed'), tr('Odaberite mjesto s popisa.', 'Choose a place from the list.'));
          }
        }}
      />
      <Field label={tr('Marina / vez (neobavezno)', 'Marina / berth (optional)')} value={location} onChangeText={setLocation} placeholder={tr('npr. ACI Marina, vez B12', 'e.g. ACI Marina, berth B12')} />
      <Chips
        label={base ? tr('Početak rada', 'Start of work') : tr('Dan polaska', 'Departure day')}
        options={[
          { value: 'today', label: tr('Danas', 'Today') },
          { value: 'tomorrow', label: tr('Sutra', 'Tomorrow') },
          { value: 'pick', label: dayMode === 'pick' && picked ? dateLabel(picked) : tr('Odaberi datum', 'Choose date'), icon: 'calendar-month-outline' as IconName },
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
        title={base ? tr('Početak rada (do 6 mjeseci unaprijed)', 'Start of work (up to 6 months ahead)') : tr('Datum polaska (do 6 mjeseci unaprijed)', 'Departure date (up to 6 months ahead)')}
        onPick={(d) => { setPicked(d); setDayMode('pick'); }}
        onClose={() => setPickerOpen(false)}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label={base ? tr('Sat početka', 'Start time') : tr('Sat polaska', 'Departure time')} value={time} onChangeText={setTime} placeholder={base ? '08:00' : '17:00'} /></View>
        {!base ? <View style={{ flex: 1 }}><Field label={tr('Trajanje (dana)', 'Duration (days)')} value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={3} placeholder="7" /></View> : null}
        <View style={{ flex: 1 }}><Field label={tr('Broj osoba', 'Number of people')} value={spots} onChangeText={setSpots} keyboardType="number-pad" /></View>
      </View>
      {base ? (
        startDay() ? (
          <IconText icon="calendar-range" color={C.sky} size={12} style={{ marginTop: -4, marginBottom: 10 }}>
            {(() => {
              const s = startDay()!; const e = new Date(s); e.setMonth(e.getMonth() + months);
              return contract === 'fixed'
                ? (months >= 1 && months <= 12 ? `${dateLabel(s)} → ${dateLabel(e)} (${months} ${tr('mj.', 'mo.')})` : `${tr('od', 'from')} ${dateLabel(s)}`)
                : `${tr('od', 'from')} ${dateLabel(s)} · ${tr('na neodređeno', 'permanent')}`;
            })()}
          </IconText>
        ) : null
      ) : <PeriodPreview start={startDay()} time={time} days={days} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label={base ? tr('Bruto plaća (€)', 'Gross pay (€)') : tr('Plaća (€)', 'Pay (€)')} value={pay} onChangeText={setPay} keyboardType="decimal-pad" placeholder={base ? (payUnit === 'hour' ? '9' : '1500') : '180'} /></View>
        <View style={{ flex: 1.4 }}>
          <Chips label={tr('Po', 'Per')} value={payUnit} onChange={setPayUnit}
            options={base
              ? [{ value: 'month', label: tr('mjesecu', 'month') }, { value: 'hour', label: tr('satu', 'hour') }]
              : [{ value: 'day', label: tr('danu', 'day') }, { value: 'week', label: tr('tjednu', 'week') }, { value: 'month', label: tr('mjesecu', 'month') }]} />
        </View>
      </View>
      <LangReqEditor value={langReq} onChange={setLangReq} />
      <Field label={tr('Tražene licence / uvjeti (neobavezno)', 'Required licences / requirements (optional)')} value={licence} onChangeText={setLicence} placeholder={base ? tr('npr. vozačka B, iskustvo s motorima', 'e.g. driving licence B, engine experience') : tr('npr. voditelj brodice B', 'e.g. skipper licence B')} />
      {contacts.length ? (
        <Chips
          label={tr('Kontakt za ovaj oglas (vidi ga samo prihvaćeni kandidat)', 'Contact for this job (only the accepted candidate sees it)')}
          options={contacts.map((c) => ({ value: c.id, label: `${contactLabel(c.label)} · ${c.phone}`, icon: (c.is_main ? 'star' : 'phone-outline') as IconName }))}
          value={contactId}
          onChange={setContactId}
        />
      ) : (
        <Text style={{ color: C.amberLight, fontSize: 12, marginBottom: 10 }}>
          {tr('Nemate upisan kontakt broj. Dodajte ga u kartici „Tvrtka" → Uredi profil, da vas prihvaćeni kandidat može nazvati.', 'You have no contact number. Add one in the “Company” tab → Edit profile so the accepted candidate can call you.')}
        </Text>
      )}
      {base ? (
        <>
          <Chips label={tr('Prijave se primaju do', 'Applications accepted until')} value="d" onChange={() => setApplyByOpen(true)}
            options={[{ value: 'd', label: applyByShown() ? dateLabel(applyByShown()!) : tr('Odaberi datum', 'Choose date'), icon: 'calendar-month-outline' as IconName }]} />
          {applyBy && startDay() && applyBy.getTime() > startDay()!.getTime() ? (
            <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>{tr('Rok ne može biti nakon početka rada, pa vrijedi do', 'The deadline cannot be after the start of work, so it is valid until')} {dateLabel(startDay()!)}</Text>
          ) : null}
          <DatePickerModal
            visible={applyByOpen}
            value={applyBy}
            min={today0}
            max={startDay() ?? maxDate}
            title={tr('Prijave se primaju do (uključivo)', 'Applications accepted until (inclusive)')}
            onPick={(d) => setApplyBy(d)}
            onClose={() => setApplyByOpen(false)}
          />
        </>
      ) : (
        <>
          <Chips label={tr('Rok za prijave (odbrojavanje)', 'Application deadline (countdown)')} value={deadline} onChange={setDeadline}
            options={edit ? [{ value: -1, label: `${tr('Ostaje isti', 'Unchanged')} · ${(() => { const d = new Date(parseTs(edit.expires_at)); return `${d.getDate()}.${d.getMonth() + 1}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; })()}` }, ...DEADLINES()] : DEADLINES()} />
          <Text style={{ color: C.dim, fontSize: 11, marginTop: -6, marginBottom: 10 }}>
            {tr('Rok za prijave nikad nije kasniji od polaska. Kandidata možete prihvatiti i nakon roka, sve do polaska.', 'The deadline is never later than departure. You can accept a candidate after the deadline, until departure.')}
          </Text>
        </>
      )}

      {!base ? <Toggle label={tr('Uz plaću idu napojnice', 'Tips on top of pay')} icon="hand-coin-outline" value={tips} onChange={setTips} /> : null}
      <Toggle label={tr('Hitna ponuda (LIVE oznaka)', 'Urgent job (LIVE badge)')} icon="lightning-bolt" value={isLive} onChange={setIsLive} />

      <View style={{ marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card }}>
        <IconText icon="scale-balance" iconColor={C.muted} size={11}>{employerNotice()}</IconText>
      </View>
      <Btn title={edit ? tr('SPREMI IZMJENE', 'SAVE CHANGES') : tr('OBJAVI PONUDU', 'POST JOB')} icon={edit ? 'content-save-outline' : 'send'} onPress={post} loading={busy} style={{ marginTop: 10 }} />
      {edit && props.onCancel ? <Btn title={tr('Odustani', 'Cancel')} variant="ghost" onPress={props.onCancel} disabled={busy} style={{ marginTop: 8 }} /> : null}
      {edit ? null : <Text style={{ color: C.dim, fontSize: 11, marginTop: 8 }}>
        {tr('Ponuda se odmah pojavljuje u aplikaciji, a posada u krugu 30 km koja radi to zanimanje dobiva push obavijest.', 'The job appears in the app right away, and crew within 30 km in that occupation get a push notification.')}
      </Text>}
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
      {tr('Razdoblje posla:', 'Job period:')} {formatRange(start.toISOString(), end.toISOString())}
    </IconText>
  );
}
