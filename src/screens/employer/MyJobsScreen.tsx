import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon, IconName, IconText } from '../../icons';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, CondRow, Empty, Screen, Title, VerifiedBadge, SegmentTabs } from '../../components';
import ContactBox from '../../contact';
import { openStored } from '../../files';
import { C } from '../../theme';
import { CATEGORIES, errorText, formatCountdown, formatPay, jobPeriodText, one, parseTs, useNow } from '../../utils';
import { jobVesselText, jobVesselType, VESSEL_TYPES, vesselDisplay, vesselTypeLabel } from '../../vessel';
import { loadVessels, Vessel } from './FleetScreen';
import { FilterSelect, Pill, SearchBox, Sort, sortBy, TableHead, TableRow, useWideWeb } from '../../webui';
import type { RepostData } from './PostJobScreen';
import ReportModal, { ReportTarget } from '../../report';
import { Avatar } from '../../avatar';
import { PendingRatings, RatingLine } from '../../ratings';
import { WorkerBrief, WorkerProfileModal } from '../../profileView';
import { employerNotice } from '../../notices';
import { tr } from '../../i18n';

type Applicant = {
  id: string;
  worker_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed' | 'quit';
  created_at: string;
  profiles: {
    full_name: string;
    avatar_path?: string | null;
    worker_profiles: WP | WP[] | null;
  } | null;
};
type WP = { title: string; rating: number | null; rating_count?: number | null; verified: boolean; languages: string; experience_years: number | null; cv_path: string | null; quit_count: number | null;
  vessels?: string | null; bio?: string | null; categories?: string[] | null };

type Job = RepostData & {
  id: string;
  status: 'active' | 'filled' | 'closed';
  filled: number;
  expires_at: string;
  is_vip: boolean;
  applications: Applicant[];
};

// Skupina na ekranu "Moji oglasi"
type Group = 'active' | 'filled' | 'archive';

// Faza oglasa u njegovom životnom ciklusu
type Phase = 'active' | 'deciding' | 'filled' | 'closed' | 'expired';

function phaseOf(job: Job, now: number): Phase {
  if (job.status === 'filled') return 'filled';
  if (job.status === 'closed') return 'closed';
  if (parseTs(job.start_at) <= now) return 'expired';          // polazak prošao, nije popunjen
  if (parseTs(job.expires_at) <= now) return 'deciding';       // rok za prijave prošao, još se bira
  return 'active';
}

const PHASE = {
  active: { text: 'Aktivan', color: C.green, icon: 'access-point' as IconName },
  deciding: { text: 'Odaberite kandidata', color: C.amberLight, icon: 'timer-sand' as IconName },
  filled: { text: 'Popunjen', color: C.sky, icon: 'anchor' as IconName },
  closed: { text: 'Otkazan', color: C.dim, icon: 'close-circle-outline' as IconName },
  expired: { text: 'Istekao', color: C.dim, icon: 'clock-outline' as IconName },
};

const APP_STATUS: Record<string, string> = {
  accepted: 'Prihvaćen',
  rejected: 'Odbijen',
  cancelled: 'U međuvremenu prihvatio drugi posao u tom terminu',
  closed: 'Oglas zatvoren prije odluke',
  pending: 'Nije odgovoreno',
  quit: 'Odustao nakon prihvaćanja',
};

const ALL = '__all';
const MANUAL_V = '__manual';
type JKey = 'title' | 'vessel' | 'place' | 'start' | 'filled' | 'pending';
const monthKey = (iso: string) => { const d = new Date(parseTs(iso)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const MONTHS = ['siječanj', 'veljača', 'ožujak', 'travanj', 'svibanj', 'lipanj', 'srpanj', 'kolovoz', 'rujan', 'listopad', 'studeni', 'prosinac'];
const monthLabel = (k: string) => { const [y, m] = k.split('-'); return `${MONTHS[Number(m) - 1]} ${y}.`; };
const shortDate = (iso: string) => { const d = new Date(parseTs(iso)); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`; };

export default function MyJobsScreen(props: {
  companyId: string; companyName: string; refreshKey: number; onRepost: (job: RepostData) => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<Group>('active');
  const [report, setReport] = useState<ReportTarget>(null);
  const [profileOf, setProfileOf] = useState<WorkerBrief | null>(null);
  // zatvorene prijave (odbijeni, oglas zatvoren, odustali...) skrivene su dok se ne otvore
  const [oldOpen, setOldOpen] = useState<Record<string, boolean>>({});
  const [noticeOpen, setNoticeOpen] = useState<string | null>(null);   // pravna napomena (vaga)
  const now = useNow(1000);
  // RAČUNALO (web): tablica s filtrima + kandidati u bočnoj ploči
  const wide = useWideWeb();
  const [q, setQ] = useState('');
  const [fVessel, setFVessel] = useState(ALL);
  const [fType, setFType] = useState(ALL);
  const [fleet, setFleet] = useState<Vessel[]>([]);
  useEffect(() => { if (wide) loadVessels(props.companyId).then(setFleet); }, [wide, props.companyId, props.refreshKey]);
  const [fCat, setFCat] = useState(ALL);
  const [fPlace, setFPlace] = useState(ALL);
  const [fMonth, setFMonth] = useState(ALL);
  const [sort, setSort] = useState<Sort<JKey>>({ key: 'start', asc: true });
  const [selId, setSelId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('jobs')
      .select(`id, title, category, vessel, location_name, lat, lng, start_at, end_at, duration, licence, tips, is_live,
               pay_amount, pay_unit, spots, filled, status, expires_at, is_vip,
               vessel_id, vessel_type, vessel_length, vessel_guests, crew_cabin, food, food_allowance, contact_id,
               contract, contract_months, notes,
               applications(id, worker_id, status, created_at, profiles(full_name, avatar_path, worker_profiles(title, rating, rating_count, verified, languages, experience_years, cv_path, quit_count, vessels, bio, categories)))`)
      .eq('company_id', props.companyId)
      .order('start_at', { ascending: true });
    if (error) Alert.alert('Greška pri učitavanju', error.message);
    else setJobs((data ?? []) as unknown as Job[]);
    setLoading(false);
  }, [props.companyId]);

  useEffect(() => { load(); }, [load, props.refreshKey]);

  async function decide(appId: string, accept: boolean) {
    setBusy(appId);
    const { error } = await supabase.rpc('decide_application', { p_application_id: appId, p_accept: accept });
    setBusy(null);
    if (error) Alert.alert('Greška', errorText(error));
    load();
  }

  async function setStatus(job: Job, status: 'filled' | 'closed') {
    const { error } = await supabase.from('jobs').update({ status }).eq('id', job.id);
    if (error) Alert.alert('Greška', errorText(error));
    load();
  }

  function finish(job: Job) {
    Alert.alert(
      'Završiti oglas?',
      'Oglas se miče iz ponuda, a kandidati koji još čekaju dobivaju obavijest da je zatvoren.',
      [
        { text: 'Odustani', style: 'cancel' },
        { text: 'Otkaži oglas', style: 'destructive', onPress: () => setStatus(job, 'closed') },
        { text: 'Popunjeno', onPress: () => setStatus(job, 'filled') },
      ],
    );
  }

  // prijava koja više nije u igri (prikazuje se prigušeno)
  const isOld = (a: Applicant) => a.status === 'rejected' || a.status === 'cancelled' || a.status === 'closed' || a.status === 'quit';

  // popis kandidata uz oglas: aktualni odmah, zatvorene prijave iza gumba (samo u "Aktivni")
  function renderApps(job: Job, apps: Applicant[], open: boolean) {
    const head = { color: C.muted, fontSize: 11, fontWeight: '800' as const, marginBottom: 6 };
    const cur = apps.filter((a) => !isOld(a));
    const old = apps.filter(isOld);
    const shown = !!oldOpen[job.id];
    const active = view === 'active';
    return (
      <>
        <Text style={head}>{active ? `KANDIDATI (${cur.length})` : 'ANGAŽIRANA POSADA'}</Text>
        {cur.length === 0
          ? <Text style={{ color: C.dim, fontSize: 12, marginBottom: 4 }}>{active && open ? 'Čekamo nove kandidate… stižu automatski.' : active ? 'Nema aktualnih prijava.' : 'Nema angažirane posade.'}</Text>
          : cur.map((a) => renderApplicant(a, open))}
        {old.length ? (
          <Pressable onPress={() => setOldOpen((m) => ({ ...m, [job.id]: !shown }))} hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6 }}>
            <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>
              {shown ? 'Sakrij zatvorene prijave' : `Zatvorene prijave (${old.length})`}
            </Text>
          </Pressable>
        ) : null}
        {shown ? old.map((a) => renderApplicant(a, open)) : null}
      </>
    );
  }

  // jedna kartica kandidata (isto na mobitelu i u bočnoj ploči na računalu)
  function renderApplicant(a: Applicant, open: boolean) {
    const wp = one(a.profiles?.worker_profiles);
    const dim = isOld(a);
    const showProfile = () => setProfileOf({
      id: a.worker_id, name: a.profiles?.full_name || 'Kandidat', photo: a.profiles?.avatar_path,
      title: wp?.title, verified: wp?.verified, experience_years: wp?.experience_years, languages: wp?.languages,
      vessels: wp?.vessels, bio: wp?.bio, categories: wp?.categories, rating: wp?.rating, rating_count: wp?.rating_count, quit_count: wp?.quit_count,
    });
    return (
      <View key={a.id} style={{
        backgroundColor: C.bg, borderColor: C.border, borderWidth: 1, borderRadius: 12,
        padding: 10, marginBottom: 6, opacity: dim ? 0.5 : 1,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={showProfile} hitSlop={6} accessibilityLabel="Profil kandidata">
            <Avatar path={a.profiles?.avatar_path} name={a.profiles?.full_name} size={48} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <Pressable onPress={showProfile} hitSlop={4}>
                <Text style={{ color: C.text, fontWeight: '800' }}>{a.profiles?.full_name || 'Kandidat'}</Text>
              </Pressable>
              {wp?.verified ? <VerifiedBadge small /> : null}
            </View>
            <Text style={{ color: C.muted, fontSize: 12 }}>
              {wp?.title || 'Profil nije ispunjen'}
              {wp?.experience_years != null ? ` · ${wp.experience_years} god. iskustva` : ''}
            </Text>
            <View style={{ marginTop: 3 }}>
              <RatingLine rating={wp?.rating} count={wp?.rating_count ?? 0} size={12}
                onPress={showProfile} />
            </View>
          </View>
        </View>
        {wp?.languages ? <IconText icon="web" iconColor={C.dim} color={C.dim} size={12}>{wp.languages}</IconText> : null}
        {wp?.quit_count ? (
          <IconText icon="alert-outline" iconColor={C.amberLight} color={C.amberLight} size={12} bold>
            Odustao od prihvaćenog posla: {wp.quit_count}×
          </IconText>
        ) : null}
        {wp?.cv_path && !dim ? (
          <Btn
            title="Otvori CV" icon="file-document-outline" small variant="ghost" style={{ alignSelf: 'flex-start', marginTop: 6 }}
            onPress={() => openStored('cv', wp.cv_path as string).catch((e) => Alert.alert('CV nije dostupan', errorText(e)))}
          />
        ) : null}
        {a.status === 'pending' && open ? (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8, gap: 8 }}>
            <Btn title="Odbij" small variant="ghost" onPress={() => decide(a.id, false)} disabled={busy === a.id} />
            <Btn title="Prihvati" icon="check" small variant="green" onPress={() => decide(a.id, true)} loading={busy === a.id} />
          </View>
        ) : (
          <Text style={{ marginTop: 4, fontSize: 12, fontWeight: '800', color: a.status === 'accepted' ? C.green : C.dim }}>
            {APP_STATUS[a.status] ?? a.status}
          </Text>
        )}
        {a.status === 'accepted' ? <ContactBox applicationId={a.id} label="KONTAKT KANDIDATA" /> : null}
        {a.status === 'accepted' && noticeOpen === a.id ? (
          <IconText icon="scale-balance" iconColor={C.dim} color={C.dim} size={11} style={{ marginTop: 6 }}>{employerNotice()}</IconText>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: a.status === 'accepted' ? 'space-between' : 'flex-end', marginTop: 6 }}>
          {a.status === 'accepted' ? (
            <Pressable onPress={() => setNoticeOpen(noticeOpen === a.id ? null : a.id)} hitSlop={10} accessibilityLabel={tr('Pravna napomena', 'Legal notice')}
              style={{ padding: 6, borderRadius: 999, borderWidth: 1, borderColor: noticeOpen === a.id ? C.muted : C.border }}>
              <Icon name="scale-balance" size={18} color={noticeOpen === a.id ? C.text : C.muted} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setReport({ userId: a.worker_id, label: `Kandidat: ${a.profiles?.full_name ?? ''}` })} hitSlop={8}>
            <IconText icon="flag-outline" iconColor={C.dim} color={C.dim} size={11}>Prijavi korisnika</IconText>
          </Pressable>
        </View>
      </View>
    );
  }

  // Tri skupine:
  //  Aktivni  = još se bira posada (i djelomično popunjeni)
  //  Popunjeni = sva mjesta popunjena, posao još nije završio (ako netko odustane, vraća se u Aktivne)
  //  Arhiva   = otkazani, istekli bez popune i završeni poslovi
  const withPhase = jobs.map((j) => ({ job: j, phase: phaseOf(j, now) }));
  const groupOf = (x: { job: Job; phase: Phase }): Group =>
    x.phase === 'active' || x.phase === 'deciding' ? 'active'
      : x.phase === 'filled' && parseTs(x.job.end_at) > now ? 'filled'
      : 'archive';
  const active = withPhase.filter((x) => groupOf(x) === 'active');
  const filledJobs = withPhase.filter((x) => groupOf(x) === 'filled');
  const archive = withPhase.filter((x) => groupOf(x) === 'archive').reverse(); // najnoviji prvi
  const list = view === 'active' ? active : view === 'filled' ? filledJobs : archive;

  // kandidati koje prikazujemo uz oglas
  const appsOf = (job: Job) => (job.applications ?? [])
    .filter((a) => a.status !== 'withdrawn')
    .filter((a) => view === 'active' || a.status === 'accepted' || a.status === 'quit')
    .sort((a, b) => parseTs(a.created_at) - parseTs(b.created_at));

  const segTabs = (
    <SegmentTabs
      options={[
        { value: 'active', label: 'Aktivni', icon: 'access-point', count: active.length },
        { value: 'filled', label: 'Popunjeni', icon: 'anchor', count: filledJobs.length },
        { value: 'archive', label: 'Arhiva', icon: 'treasure-chest-outline', count: archive.length },
      ]}
      value={view}
      onChange={(v) => { setView(v); setSelId(null); setSort({ key: 'start', asc: v !== 'archive' }); }}
    />
  );

  if (wide) {
    const distinct = (f: (j: Job) => string) => Array.from(new Set(jobs.map(f).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'hr'));
    // plovila iz flote (trenutni naziv); oglasi bez plovila iz flote -> "ručni unos"
    const byId = new Map(fleet.map((v) => [v.id, v]));
    const vesselKey = (j: Job) => (j.vessel_id && byId.has(j.vessel_id) ? j.vessel_id : MANUAL_V);
    const vesselName = (j: Job) => { const v = j.vessel_id ? byId.get(j.vessel_id) : undefined; return v ? vesselDisplay(v) : (j.vessel ?? ''); };
    const usedIds = new Set(jobs.map(vesselKey));
    const vesselOpts = [
      ...fleet.filter((v) => usedIds.has(v.id)).map((v) => ({ value: v.id, label: vesselDisplay(v) })),
      ...(usedIds.has(MANUAL_V) ? [{ value: MANUAL_V, label: 'Ostala plovila (ručni unos)' }] : []),
    ];
    const typeOf = (j: Job) => jobVesselType(j.vessel_type, j.vessel);   // i stari oglasi bez kategorije
    const types = VESSEL_TYPES.filter((vt) => jobs.some((j) => typeOf(j) === vt.value));
    const places = distinct((j) => j.location_name);
    const cats = CATEGORIES.filter((c) => jobs.some((j) => j.category === c.id));
    const months = Array.from(new Set(list.map((x) => monthKey(x.job.start_at)))).sort();
    const tq = q.trim().toLowerCase();
    const pendingOf = (j: Job) => (j.applications ?? []).filter((a) => a.status === 'pending').length;
    const filtered = list.filter(({ job }) =>
      (fVessel === ALL || vesselKey(job) === fVessel) && (fType === ALL || typeOf(job) === fType) && (fCat === ALL || job.category === fCat) &&
      (fPlace === ALL || job.location_name === fPlace) && (fMonth === ALL || monthKey(job.start_at) === fMonth) &&
      (!tq || [job.title, vesselName(job), job.location_name].some((v) => (v ?? '').toLowerCase().includes(tq))));
    const get: Record<JKey, (x: { job: Job }) => string | number | null> = {
      title: (x) => x.job.title, vessel: (x) => vesselName(x.job) || null, place: (x) => x.job.location_name,
      start: (x) => parseTs(x.job.start_at), filled: (x) => x.job.filled / Math.max(1, x.job.spots), pending: (x) => pendingOf(x.job),
    };
    const rows = sortBy(filtered, get[sort.key], sort.asc);
    const anyFilter = !!tq || fVessel !== ALL || fType !== ALL || fCat !== ALL || fPlace !== ALL || fMonth !== ALL;
    const reset = () => { setQ(''); setFVessel(ALL); setFType(ALL); setFCat(ALL); setFPlace(ALL); setFMonth(ALL); };
    const sel = withPhase.find((x) => x.job.id === selId) ?? null;
    // uz otvorenu ploču s kandidatima tablica je uža: skrivamo Mjesto (i Prijava u Popunjenima / Arhivi)
    const narrow = !!sel;
    const showPending = !narrow || view === 'active';
    const COLS_ALL: { key: JKey | null; label: string; flex: number }[] = [
      { key: 'title', label: 'OGLAS', flex: 2.2 }, { key: 'vessel', label: 'PLOVILO', flex: 1.8 }, { key: 'place', label: 'MJESTO', flex: 1.3 },
      { key: 'start', label: 'POČETAK', flex: 1 }, { key: 'filled', label: 'POPUNJENO', flex: 0.9 },
      { key: 'pending', label: view === 'active' ? 'NA ČEKANJU' : 'PRIJAVA', flex: 0.9 }, { key: null, label: view === 'active' ? 'ISTJEČE' : 'STATUS', flex: 1.2 },
    ];
    const COLS = COLS_ALL.filter((c) => !(narrow && c.key === 'place') && !(c.key === 'pending' && !showPending));

    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ flex: 1 }}>
          <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
            <PendingRatings refreshKey={props.refreshKey} />
            <Title icon="radar">Moji oglasi · {props.companyName}</Title>
            {segTabs}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10, marginBottom: 10 }}>
              <SearchBox value={q} onChange={setQ} placeholder="Traži po nazivu, plovilu ili mjestu…" width={250} />
              <FilterSelect label="KATEGORIJA" value={fType} onChange={setFType} width={140}
                options={[{ value: ALL, label: 'Sve kategorije' }, ...types.map((vt) => ({ value: vt.value as string, label: vt.label }))]} />
              <FilterSelect label="PLOVILO" value={fVessel} onChange={setFVessel} width={160}
                options={[{ value: ALL, label: 'Sva plovila' }, ...vesselOpts]} />
              <FilterSelect label="ZANIMANJE" value={fCat} onChange={setFCat} width={130}
                options={[{ value: ALL, label: 'Sva zanimanja' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
              <FilterSelect label="MJESTO POLASKA" value={fPlace} onChange={setFPlace} width={140}
                options={[{ value: ALL, label: 'Sva mjesta' }, ...places.map((v) => ({ value: v, label: v }))]} />
              <FilterSelect label="MJESEC POLASKA" value={fMonth} onChange={setFMonth} width={140}
                options={[{ value: ALL, label: 'Svi mjeseci' }, ...months.map((m) => ({ value: m, label: monthLabel(m) }))]} />
              {anyFilter ? <Btn title="Poništi filtre" icon="filter-off-outline" small variant="ghost" onPress={reset} /> : null}
            </View>
            <TableHead cols={COLS} sort={sort} onSort={setSort} />
            {loading ? <Empty text="Učitavanje…" />
              : rows.length === 0 ? <Empty text={list.length ? 'Nijedan oglas ne odgovara filtrima.' : view === 'active' ? 'Nemate aktivnih oglasa. Objavite ponudu na kartici „Objava".' : 'Nema oglasa u ovoj skupini.'} />
              : rows.map(({ job, phase }) => {
                const ph = PHASE[phase];
                const pend = pendingOf(job);
                const total = (job.applications ?? []).filter((a) => a.status !== 'withdrawn').length;
                return (
                  <TableRow key={job.id} selected={job.id === selId} onPress={() => setSelId(job.id === selId ? null : job.id)}>
                    <View style={{ flex: 2.2, paddingRight: 6 }}>
                      <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{job.title}</Text>
                      <Text style={{ color: C.muted, fontSize: 12 }}>{formatPay(job.pay_amount, job.pay_unit)}</Text>
                    </View>
                    <View style={{ flex: 1.8, flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
                      {job.contract ? <Icon name="office-building-marker-outline" size={16} color={C.muted} style={{ marginRight: 6 }} /> : typeOf(job) ? <Icon name={(vesselTypeLabel(typeOf(job))?.icon ?? 'boat:other') as IconName} size={16} color={C.muted} style={{ marginRight: 6 }} /> : null}
                      <Text style={{ color: job.contract ? C.muted : C.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{job.contract ? 'Rad u bazi' : vesselName(job) || '—'}</Text>
                    </View>
                    {!narrow ? <Text style={{ flex: 1.3, color: C.text, fontSize: 13, paddingRight: 6 }} numberOfLines={1}>{job.location_name}</Text> : null}
                    <Text style={{ flex: 1, color: C.text, fontSize: 13 }}>{shortDate(job.start_at)}</Text>
                    <Text style={{ flex: 0.9, color: job.filled >= job.spots ? C.green : C.text, fontSize: 13, fontWeight: '700' }}>{job.filled}/{job.spots}</Text>
                    {showPending ? <View style={{ flex: 0.9 }}>
                      {view === 'active'
                        ? (pend ? <View style={{ alignSelf: 'flex-start', backgroundColor: C.amber, borderRadius: 9, minWidth: 20, paddingHorizontal: 6, alignItems: 'center' }}><Text style={{ color: '#02142b', fontSize: 11, fontWeight: '800' }}>{pend}</Text></View> : <Text style={{ color: C.dim }}>0</Text>)
                        : <Text style={{ color: C.muted, fontSize: 13 }}>{total}</Text>}
                    </View> : null}
                    <View style={{ flex: 1.2 }}>
                      {phase === 'active'
                        ? <IconText icon="timer-sand" size={12} color={C.muted} iconColor={C.dim}>{formatCountdown(parseTs(job.expires_at) - now)}</IconText>
                        : <Pill text={ph.text} color={ph.color} icon={ph.icon} />}
                    </View>
                  </TableRow>
                );
              })}
            <Text style={{ color: C.dim, fontSize: 12, marginTop: 10 }}>
              Prikazano {rows.length} od {list.length} · klik na naslov stupca = sortiranje · klik na oglas = kandidati
            </Text>
          </Screen>
        </View>

        {sel ? (() => {
          const { job, phase } = sel;
          const open = phase === 'active' || phase === 'deciding';
          const apps = appsOf(job);
          return (
            <View style={{ width: 420, borderLeftWidth: 1, borderLeftColor: C.border, backgroundColor: C.card }}>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Text style={{ color: C.text, fontSize: 17, fontWeight: '700', flex: 1, marginRight: 8 }}>{job.title}</Text>
                  <Pressable onPress={() => setSelId(null)} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
                </View>
                <View style={{ marginTop: 8, gap: 3 }}>
                  {jobVesselText(job) ? <IconText icon={(vesselTypeLabel(jobVesselType(job.vessel_type, job.vessel))?.icon ?? 'boat:other') as IconName} size={12}>{jobVesselText(job)}</IconText> : null}
                  <IconText icon="map-marker-outline" size={12}>{job.location_name}</IconText>
                  <IconText icon="calendar-month-outline" size={12}>{jobPeriodText(job)}</IconText>
                  {job.contract ? <IconText icon="office-building-marker-outline" size={12}>Rad u bazi</IconText> : null}
                  <IconText icon="cash" size={12}>{formatPay(job.pay_amount, job.pay_unit)} · angažirano {job.filled}/{job.spots}</IconText>
                </View>
                <CondRow cabin={job.crew_cabin} food={job.food} allowance={job.food_allowance} />
                {job.notes ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 8, lineHeight: 17 }} numberOfLines={4}>{job.notes}</Text> : null}
                <View style={{ marginTop: 8 }}><Pill text={PHASE[phase].text} color={PHASE[phase].color} icon={PHASE[phase].icon} /></View>
                {phase === 'deciding' ? (
                  <Text style={{ color: C.amberLight, fontSize: 12, marginTop: 6 }}>Rok za prijave je istekao. Kandidata možete prihvatiti sve do polaska.</Text>
                ) : null}
                <View style={{ marginTop: 16 }}>{renderApps(job, apps, open)}</View>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  {open ? <Btn title="Završi oglas" icon="flag-checkered" small variant="ghost" onPress={() => finish(job)} /> : null}
                  {!open ? <Btn title="Objavi ponovno" icon="repeat" small variant={view === 'filled' ? 'ghost' : 'primary'} onPress={() => props.onRepost(job)} /> : null}
                </View>
              </ScrollView>
            </View>
          );
        })() : null}
        <ReportModal target={report} onClose={() => setReport(null)} />
        <WorkerProfileModal worker={profileOf} onClose={() => setProfileOf(null)} />
      </View>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
      <PendingRatings refreshKey={props.refreshKey} />
      <Title>Moji oglasi · {props.companyName}</Title>
      {segTabs}

      {loading ? <Empty text="Učitavanje…" />
        : list.length === 0 ? (
          <Empty text={view === 'active'
            ? 'Nemate aktivnih oglasa. Objavite ponudu na kartici „Objava" ili ponovno objavite oglas iz arhive.'
            : view === 'filled'
            ? 'Nema popunjenih oglasa. Kad prihvatite posadu za sva mjesta, oglas se seli ovamo do kraja posla.'
            : 'Arhiva je prazna. Ovdje dolaze otkazani oglasi, oglasi koji su istekli bez popune i završeni poslovi.'} />
        )
        : list.map(({ job, phase }) => {
            const ph = PHASE[phase];
            const open = phase === 'active' || phase === 'deciding';
            const apps = (job.applications ?? [])
              .filter((a) => a.status !== 'withdrawn')
              .filter((a) => view === 'active' || a.status === 'accepted' || a.status === 'quit') // inače samo angažirana posada (i tko je odustao)
              .sort((a, b) => parseTs(a.created_at) - parseTs(b.created_at));
            const total = (job.applications ?? []).filter((a) => a.status !== 'withdrawn').length;

            return (
              <Card key={job.id} style={[job.is_vip && open ? { borderColor: C.amber, borderWidth: 2 } : {}, view === 'archive' ? { opacity: 0.9 } : {}]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: C.text, fontWeight: '900', flex: 1, marginRight: 8 }}>{job.title}</Text>
                  <Badge text={ph.text} icon={ph.icon} color={ph.color} />
                </View>
                <View style={{ marginTop: 6, gap: 3 }}>
                  {jobVesselText(job) ? <IconText icon={(vesselTypeLabel(jobVesselType(job.vessel_type, job.vessel))?.icon ?? 'boat:sailboat') as IconName} size={12}>{jobVesselText(job)}</IconText> : null}
                  <IconText icon="map-marker-outline" size={12}>{job.location_name}</IconText>
                  <IconText icon="calendar-month-outline" size={12}>{jobPeriodText(job)}</IconText>
                  {job.contract ? <IconText icon="office-building-marker-outline" size={12}>Rad u bazi</IconText> : null}
                  <IconText icon="cash" size={12}>{formatPay(job.pay_amount, job.pay_unit)}</IconText>
                </View>
                <CondRow cabin={job.crew_cabin} food={job.food} allowance={job.food_allowance} />
                {job.notes ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 8, lineHeight: 17 }} numberOfLines={4}>{job.notes}</Text> : null}

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={{ color: C.text, fontSize: 12 }}>
                    Angažirano: <Text style={{ fontWeight: '900' }}>{job.filled}/{job.spots}</Text>
                    {view !== 'active' ? <Text style={{ color: C.dim }}> · prijava: {total}</Text> : null}
                  </Text>
                  {phase === 'active' ? (
                    <Text style={{ color: C.amberLight, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                      ⏱ {formatCountdown(parseTs(job.expires_at) - now)}
                    </Text>
                  ) : null}
                </View>
                {phase === 'deciding' ? (
                  <Text style={{ color: C.amberLight, fontSize: 12, marginTop: 4 }}>
                    Rok za prijave je istekao. Kandidata možete prihvatiti sve do polaska.
                  </Text>
                ) : null}

                {apps.length > 0 || view === 'active' ? (
                  <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border }}>
                    {renderApps(job, apps, open)}
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                  {open ? <Btn title="Završi oglas" icon="flag-checkered" small variant="ghost" onPress={() => finish(job)} /> : null}
                  {!open ? <Btn title="Objavi ponovno" icon="repeat" small variant={view === 'filled' ? 'ghost' : 'primary'} onPress={() => props.onRepost(job)} /> : null}
                </View>
              </Card>
            );
          })}
      <ReportModal target={report} onClose={() => setReport(null)} />
      <WorkerProfileModal worker={profileOf} onClose={() => setProfileOf(null)} />
    </Screen>
  );
}
