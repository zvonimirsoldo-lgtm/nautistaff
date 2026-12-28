import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon, IconName, IconText } from '../../icons';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, CondRow, Empty, Screen, Title, VerifiedBadge, SegmentTabs, LongText } from '../../components';
import ContactBox from '../../contact';
import { openStored } from '../../files';
import { C } from '../../theme';
import { CATEGORIES, errorText, formatCountdown, formatPay, jobPeriodText, one, parseTs, useNow } from '../../utils';
import { jobVesselText, jobVesselType, VESSEL_TYPES, vesselDisplay, vesselTypeLabel } from '../../vessel';
import { loadVessels, Vessel } from './FleetScreen';
import { FilterSelect, Pill, SearchBox, Sort, sortBy, TableHead, TableRow, useWideWeb } from '../../webui';
import type { EditInfo, RepostData } from './PostJobScreen';
import ReportModal, { ReportTarget } from '../../report';
import { Avatar } from '../../avatar';
import { blockListeners } from '../../blocks';
import { PendingRatings, RatingLine } from '../../ratings';
import { WorkerBrief, WorkerProfileModal } from '../../profileView';
import { employerNotice } from '../../notices';
import { tr } from '../../i18n';
import { asLevels, asReqs, CandidateLangMatch, LangChips } from '../../languages';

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
type WP = { title: string; rating: number | null; rating_count?: number | null; verified: boolean; languages: string; lang_levels?: unknown; experience_years: number | null; cv_path: string | null; quit_count: number | null;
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

function groupOfJob(job: Job, now: number): Group {
  const phase = phaseOf(job, now);
  return phase === 'active' || phase === 'deciding' ? 'active'
    : phase === 'filled' && parseTs(job.end_at) > now ? 'filled'
    : 'archive';
}

const PHASE = {
  active: { get text() { return tr('Aktivan', 'Active'); }, get color() { return C.green; }, icon: 'access-point' as IconName },
  deciding: { get text() { return tr('Odaberite kandidata', 'Choose a candidate'); }, get color() { return C.amberLight; }, icon: 'timer-sand' as IconName },
  filled: { get text() { return tr('Popunjen', 'Position filled'); }, get color() { return C.sky; }, icon: 'anchor' as IconName },
  closed: { get text() { return tr('Otkazan', 'Cancelled'); }, get color() { return C.dim; }, icon: 'close-circle-outline' as IconName },
  expired: { get text() { return tr('Istekao', 'Expired'); }, get color() { return C.dim; }, icon: 'clock-outline' as IconName },
};

const APP_STATUS = (): Record<string, string> => ({
  accepted: tr('Prihvaćen', 'Accepted'),
  rejected: tr('Odbijen', 'Rejected'),
  cancelled: tr('U međuvremenu prihvatio drugi posao u tom terminu', 'Meanwhile accepted another job at the same time'),
  closed: tr('Oglas zatvoren prije odluke', 'Job closed before a decision'),
  pending: tr('Nije odgovoreno', 'Not answered'),
  quit: tr('Odustao nakon prihvaćanja', 'Withdrew after acceptance'),
});

const ALL = '__all';
const MANUAL_V = '__manual';
type JKey = 'title' | 'vessel' | 'place' | 'start' | 'filled' | 'pending';
const monthKey = (iso: string) => { const d = new Date(parseTs(iso)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const MONTHS = ['siječanj', 'veljača', 'ožujak', 'travanj', 'svibanj', 'lipanj', 'srpanj', 'kolovoz', 'rujan', 'listopad', 'studeni', 'prosinac'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthLabel = (k: string) => { const [y, m] = k.split('-'); return tr(`${MONTHS[Number(m) - 1]} ${y}.`, `${MONTHS_EN[Number(m) - 1]} ${y}`); };
const shortDate = (iso: string) => { const d = new Date(parseTs(iso)); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`; };

export default function MyJobsScreen(props: {
  companyId: string; companyName: string; refreshKey: number; onRepost: (job: RepostData) => void;
  onEdit?: (job: RepostData, edit: EditInfo) => void;
  focusJob?: string | null; focusRating?: string | null;   // dodir na obavijest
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

  // UREĐIVANJE aktivnog oglasa (v2.47)
  function editJob(job: Job) {
    props.onEdit?.(job, {
      id: job.id, filled: job.filled, expires_at: job.expires_at,
      accepted: (job.applications ?? []).filter((a) => a.status === 'accepted').length,
    });
  }

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('jobs')
      .select(`id, title, category, vessel, location_name, lat, lng, start_at, end_at, duration, licence, tips, is_live,
               pay_amount, pay_unit, spots, filled, status, expires_at, is_vip,
               vessel_id, vessel_type, vessel_length, vessel_guests, crew_cabin, food, food_allowance, contact_id,
               contract, contract_months, notes, lang_req,
               applications(id, worker_id, status, created_at, profiles(full_name, avatar_path, worker_profiles(title, rating, rating_count, verified, languages, lang_levels, experience_years, cv_path, quit_count, vessels, bio, categories)))`)
      .eq('company_id', props.companyId)
      .order('start_at', { ascending: true });
    if (error) Alert.alert(tr('Greška pri učitavanju', 'Loading error'), error.message);
    else {
      // prijave posade koju je poslodavac blokirao se ne prikazuju
      const { data: bl } = await supabase.from('user_blocks').select('blocked_id');
      const blocked = new Set(((bl ?? []) as { blocked_id: string }[]).map((b) => b.blocked_id));
      const list = (data ?? []) as unknown as Job[];
      setJobs(blocked.size ? list.map((j) => ({ ...j, applications: (j.applications ?? []).filter((a) => !blocked.has(a.worker_id)) })) : list);
    }
    setLoading(false);
  }, [props.companyId]);

  useEffect(() => { load(); }, [load, props.refreshKey]);
  useEffect(() => { blockListeners.add(load); return () => { blockListeners.delete(load); }; }, [load]);
  // dodir na obavijest: prebaci na skupinu u kojoj je oglas i otvori ga
  const focusDone = React.useRef(false);
  useEffect(() => {
    if (loading || focusDone.current || !props.focusJob) return;
    focusDone.current = true;
    const j = jobs.find((x) => x.id === props.focusJob);
    if (!j) return;
    setView(groupOfJob(j, Date.now()));
    setSelId(j.id);
    setOldOpen((o) => ({ ...o, [j.id]: true }));
  }, [loading, jobs, props.focusJob]);

  async function decide(appId: string, accept: boolean) {
    setBusy(appId);
    const { error } = await supabase.rpc('decide_application', { p_application_id: appId, p_accept: accept });
    setBusy(null);
    if (error) Alert.alert(tr('Greška', 'Error'), errorText(error));
    load();
  }

  async function setStatus(job: Job, status: 'filled' | 'closed') {
    const { error } = await supabase.from('jobs').update({ status }).eq('id', job.id);
    if (error) Alert.alert(tr('Greška', 'Error'), errorText(error));
    load();
  }

  function finish(job: Job) {
    Alert.alert(
      tr('Završiti oglas?', 'Finish the job post?'),
      tr('Oglas se miče iz ponuda, a kandidati koji još čekaju dobivaju obavijest da je zatvoren.', 'The job is removed from offers and candidates still waiting are notified that it is closed.'),
      [
        { text: tr('Odustani', 'Cancel'), style: 'cancel' },
        { text: tr('Otkaži oglas', 'Cancel job'), style: 'destructive', onPress: () => setStatus(job, 'closed') },
        { text: tr('Popunjeno', 'Position filled'), onPress: () => setStatus(job, 'filled') },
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
        <Text style={head}>{active ? `${tr('KANDIDATI', 'CANDIDATES')} (${cur.length})` : tr('ANGAŽIRANA POSADA', 'HIRED CREW')}</Text>
        {cur.length === 0
          ? <Text style={{ color: C.dim, fontSize: 12, marginBottom: 4 }}>{active && open ? tr('Čekamo nove kandidate… stižu automatski.', 'Waiting for new candidates… they arrive automatically.') : active ? tr('Nema aktualnih prijava.', 'No current applications.') : tr('Nema angažirane posade.', 'No hired crew.')}</Text>
          : cur.map((a) => renderApplicant(a, open, job))}
        {old.length ? (
          <Pressable onPress={() => setOldOpen((m) => ({ ...m, [job.id]: !shown }))} hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6 }}>
            <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>
              {shown ? tr('Sakrij zatvorene prijave', 'Hide closed applications') : `${tr('Zatvorene prijave', 'Closed applications')} (${old.length})`}
            </Text>
          </Pressable>
        ) : null}
        {shown ? old.map((a) => renderApplicant(a, open, job)) : null}
      </>
    );
  }

  // jedna kartica kandidata (isto na mobitelu i u bočnoj ploči na računalu)
  function renderApplicant(a: Applicant, open: boolean, job?: Job) {
    const wp = one(a.profiles?.worker_profiles);
    const dim = isOld(a);
    const showProfile = () => setProfileOf({
      id: a.worker_id, name: a.profiles?.full_name || tr('Kandidat', 'Candidate'), photo: a.profiles?.avatar_path,
      title: wp?.title, verified: wp?.verified, experience_years: wp?.experience_years, languages: asLevels(wp?.lang_levels).length ? '' : wp?.languages, lang_levels: asLevels(wp?.lang_levels),
      vessels: wp?.vessels, bio: wp?.bio, categories: wp?.categories, rating: wp?.rating, rating_count: wp?.rating_count, quit_count: wp?.quit_count,
    });
    return (
      <View key={a.id} style={{
        backgroundColor: C.bg, borderColor: C.border, borderWidth: 1, borderRadius: 12,
        padding: 10, marginBottom: 6, opacity: dim ? 0.5 : 1,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={showProfile} hitSlop={6} accessibilityLabel={tr('Profil kandidata', 'Candidate profile')}>
            <Avatar path={a.profiles?.avatar_path} name={a.profiles?.full_name} size={48} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <Pressable onPress={showProfile} hitSlop={4}>
                <Text style={{ color: C.text, fontWeight: '800' }}>{a.profiles?.full_name || tr('Kandidat', 'Candidate')}</Text>
              </Pressable>
              {wp?.verified ? <VerifiedBadge small /> : null}
            </View>
            <Text style={{ color: C.muted, fontSize: 12 }}>
              {wp?.title || tr('Profil nije ispunjen', 'Profile not filled in')}
              {wp?.experience_years != null ? tr(` · ${wp.experience_years} god. iskustva`, ` · ${wp.experience_years} yrs experience`) : ''}
            </Text>
            <View style={{ marginTop: 3 }}>
              <RatingLine rating={wp?.rating} count={wp?.rating_count ?? 0} size={12}
                onPress={showProfile} />
            </View>
          </View>
        </View>
        {asLevels(wp?.lang_levels).length
          ? <View style={{ marginTop: 6 }}><LangChips list={asLevels(wp?.lang_levels)} /></View>
          : wp?.languages ? <IconText icon="web" iconColor={C.dim} color={C.dim} size={12}>{wp.languages}</IconText> : null}
        {job && a.status === 'pending' ? <CandidateLangMatch req={asReqs(job.lang_req)} have={asLevels(wp?.lang_levels)} /> : null}
        {wp?.quit_count ? (
          <IconText icon="alert-outline" iconColor={C.amberLight} color={C.amberLight} size={12} bold>
            {tr('Odustao od prihvaćenog posla:', 'Withdrew from an accepted job:')} {wp.quit_count}×
          </IconText>
        ) : null}
        {wp?.cv_path && !dim ? (
          <Btn
            title={tr('Otvori CV', 'Open CV')} icon="file-document-outline" small variant="ghost" style={{ alignSelf: 'flex-start', marginTop: 6 }}
            onPress={() => openStored('cv', wp.cv_path as string).catch((e) => Alert.alert(tr('CV nije dostupan', 'CV not available'), errorText(e)))}
          />
        ) : null}
        {a.status === 'pending' && open ? (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8, gap: 8 }}>
            <Btn title={tr('Odbij', 'Reject')} small variant="ghost" onPress={() => decide(a.id, false)} disabled={busy === a.id} />
            <Btn title={tr('Prihvati', 'Accept')} icon="check" small variant="green" onPress={() => decide(a.id, true)} loading={busy === a.id} />
          </View>
        ) : (
          <Text style={{ marginTop: 4, fontSize: 12, fontWeight: '800', color: a.status === 'accepted' ? C.green : C.dim }}>
            {APP_STATUS()[a.status] ?? a.status}
          </Text>
        )}
        {a.status === 'accepted' ? <ContactBox applicationId={a.id} label={tr('KONTAKT KANDIDATA', 'CANDIDATE CONTACT')} /> : null}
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
          <Pressable onPress={() => setReport({ userId: a.worker_id, label: `${tr('Kandidat', 'Candidate')}: ${a.profiles?.full_name ?? ''}` })} hitSlop={8}>
            <IconText icon="flag-outline" iconColor={C.dim} color={C.dim} size={11}>{tr('Prijavi korisnika', 'Report user')}</IconText>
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
  const groupOf = (x: { job: Job; phase: Phase }): Group => groupOfJob(x.job, now);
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
        { value: 'active', label: tr('Aktivni', 'Active'), icon: 'access-point', count: active.length },
        { value: 'filled', label: tr('Popunjeni', 'Position filled'), icon: 'anchor', count: filledJobs.length },
        { value: 'archive', label: tr('Arhiva', 'Archive'), icon: 'treasure-chest-outline', count: archive.length },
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
    const vesselName = (j: Job) => { const v = j.vessel_id ? byId.get(j.vessel_id) : undefined; return v ? vesselDisplay(v) : (VESSEL_TYPES.find((t) => t.hr === j.vessel)?.label ?? j.vessel ?? ''); };
    const usedIds = new Set(jobs.map(vesselKey));
    const vesselOpts = [
      ...fleet.filter((v) => usedIds.has(v.id)).map((v) => ({ value: v.id, label: vesselDisplay(v) })),
      ...(usedIds.has(MANUAL_V) ? [{ value: MANUAL_V, label: tr('Ostala plovila (ručni unos)', 'Other boats (manual entry)') }] : []),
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
      { key: 'title', label: tr('OGLAS', 'JOB'), flex: 2.2 }, { key: 'vessel', label: tr('PLOVILO', 'BOAT'), flex: 1.8 }, { key: 'place', label: tr('MJESTO', 'PLACE'), flex: 1.3 },
      { key: 'start', label: tr('POČETAK', 'START'), flex: 1 }, { key: 'filled', label: tr('POPUNJENO', 'FILLED'), flex: 0.9 },
      { key: 'pending', label: view === 'active' ? tr('NA ČEKANJU', 'PENDING') : tr('PRIJAVA', 'APPLIED'), flex: 0.9 }, { key: null, label: view === 'active' ? tr('ISTJEČE', 'EXPIRES') : 'STATUS', flex: 1.2 },
    ];
    const COLS = COLS_ALL.filter((c) => !(narrow && c.key === 'place') && !(c.key === 'pending' && !showPending));

    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ flex: 1 }}>
          <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
            <PendingRatings refreshKey={props.refreshKey} openId={props.focusRating} />
            <Title icon="radar">{tr('Moji oglasi', 'My jobs')} · {props.companyName}</Title>
            {segTabs}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10, marginBottom: 10 }}>
              <SearchBox value={q} onChange={setQ} placeholder={tr('Traži po nazivu, plovilu ili mjestu…', 'Search by title, boat or place…')} width={250} />
              <FilterSelect label={tr('KATEGORIJA', 'CATEGORY')} value={fType} onChange={setFType} width={140}
                options={[{ value: ALL, label: tr('Sve kategorije', 'All categories') }, ...types.map((vt) => ({ value: vt.value as string, label: vt.label }))]} />
              <FilterSelect label={tr('PLOVILO', 'BOAT')} value={fVessel} onChange={setFVessel} width={160}
                options={[{ value: ALL, label: tr('Sva plovila', 'All boats') }, ...vesselOpts]} />
              <FilterSelect label={tr('ZANIMANJE', 'OCCUPATION')} value={fCat} onChange={setFCat} width={130}
                options={[{ value: ALL, label: tr('Sva zanimanja', 'All occupations') }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
              <FilterSelect label={tr('MJESTO POLASKA', 'DEPARTURE PLACE')} value={fPlace} onChange={setFPlace} width={140}
                options={[{ value: ALL, label: tr('Sva mjesta', 'All places') }, ...places.map((v) => ({ value: v, label: v }))]} />
              <FilterSelect label={tr('MJESEC POLASKA', 'DEPARTURE MONTH')} value={fMonth} onChange={setFMonth} width={140}
                options={[{ value: ALL, label: tr('Svi mjeseci', 'All months') }, ...months.map((m) => ({ value: m, label: monthLabel(m) }))]} />
              {anyFilter ? <Btn title={tr('Poništi filtre', 'Clear filters')} icon="filter-off-outline" small variant="ghost" onPress={reset} /> : null}
            </View>
            <TableHead cols={COLS} sort={sort} onSort={setSort} />
            {loading ? <Empty text={tr('Učitavanje…', 'Loading…')} />
              : rows.length === 0 ? <Empty text={list.length ? tr('Nijedan oglas ne odgovara filtrima.', 'No jobs match the filters.') : view === 'active' ? tr('Nemate aktivnih oglasa. Objavite ponudu na kartici „Objava".', 'You have no active jobs. Post one in the “Post” tab.') : tr('Nema oglasa u ovoj skupini.', 'No jobs in this group.')} />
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
                      <Text style={{ color: job.contract ? C.muted : C.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{job.contract ? tr('Rad u bazi', 'Base job') : vesselName(job) || '—'}</Text>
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
              {tr(`Prikazano ${rows.length} od ${list.length} · klik na naslov stupca = sortiranje · klik na oglas = kandidati`, `Showing ${rows.length} of ${list.length} · click a column title = sort · click a job = candidates`)}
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
                  {job.contract ? <IconText icon="office-building-marker-outline" size={12}>{tr('Rad u bazi', 'Base job')}</IconText> : null}
                  <IconText icon="cash" size={12}>{formatPay(job.pay_amount, job.pay_unit)} · {tr('angažirano', 'hired')} {job.filled}/{job.spots}</IconText>
                </View>
                <CondRow cabin={job.crew_cabin} food={job.food} allowance={job.food_allowance} />
                {job.notes ? <View style={{ marginTop: 8 }}><LongText text={job.notes} lines={4} style={{ color: C.muted, fontSize: 12, lineHeight: 17 }} /></View> : null}
                <View style={{ marginTop: 8 }}><Pill text={PHASE[phase].text} color={PHASE[phase].color} icon={PHASE[phase].icon} /></View>
                {phase === 'deciding' ? (
                  <Text style={{ color: C.amberLight, fontSize: 12, marginTop: 6 }}>{tr('Rok za prijave je istekao. Kandidata možete prihvatiti sve do polaska.', 'The application deadline has passed. You can accept a candidate until departure.')}</Text>
                ) : null}
                <View style={{ marginTop: 16 }}>{renderApps(job, apps, open)}</View>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  {open && job.status === 'active' && props.onEdit ? <Btn title={tr('Uredi', 'Edit')} icon="pencil-outline" small variant="ghost" onPress={() => editJob(job)} /> : null}
                  {open ? <Btn title={tr('Završi oglas', 'Finish job')} icon="flag-checkered" small variant="ghost" onPress={() => finish(job)} /> : null}
                  {!open ? <Btn title={tr('Objavi ponovno', 'Post again')} icon="repeat" small variant={view === 'filled' ? 'ghost' : 'primary'} onPress={() => props.onRepost(job)} /> : null}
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
      <PendingRatings refreshKey={props.refreshKey} openId={props.focusRating} />
      <Title>{tr('Moji oglasi', 'My jobs')} · {props.companyName}</Title>
      {segTabs}

      {loading ? <Empty text={tr('Učitavanje…', 'Loading…')} />
        : list.length === 0 ? (
          <Empty text={view === 'active'
            ? tr('Nemate aktivnih oglasa. Objavite ponudu na kartici „Objava" ili ponovno objavite oglas iz arhive.', 'You have no active jobs. Post one in the “Post” tab or repost a job from the archive.')
            : view === 'filled'
            ? tr('Nema popunjenih oglasa. Kad prihvatite posadu za sva mjesta, oglas se seli ovamo do kraja posla.', 'No filled positions. When you hire crew for all spots, the job moves here until the work ends.')
            : tr('Arhiva je prazna. Ovdje dolaze otkazani oglasi, oglasi koji su istekli bez popune i završeni poslovi.', 'The archive is empty. Cancelled jobs, jobs that expired unfilled and finished jobs go here.')} />
        )
        : (props.focusJob ? [...list.filter((x) => x.job.id === props.focusJob), ...list.filter((x) => x.job.id !== props.focusJob)] : list).map(({ job, phase }) => {
            const ph = PHASE[phase];
            const open = phase === 'active' || phase === 'deciding';
            const apps = (job.applications ?? [])
              .filter((a) => a.status !== 'withdrawn')
              .filter((a) => view === 'active' || a.status === 'accepted' || a.status === 'quit') // inače samo angažirana posada (i tko je odustao)
              .sort((a, b) => parseTs(a.created_at) - parseTs(b.created_at));
            const total = (job.applications ?? []).filter((a) => a.status !== 'withdrawn').length;

            return (
              <Card key={job.id} style={[job.is_vip && open ? { borderColor: C.amber, borderWidth: 2 } : {}, view === 'archive' ? { opacity: 0.9 } : {}, job.id === props.focusJob ? { borderColor: C.sky, borderWidth: 2 } : {}]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: C.text, fontWeight: '900', flex: 1, marginRight: 8 }}>{job.title}</Text>
                  <Badge text={ph.text} icon={ph.icon} color={ph.color} />
                </View>
                <View style={{ marginTop: 6, gap: 3 }}>
                  {jobVesselText(job) ? <IconText icon={(vesselTypeLabel(jobVesselType(job.vessel_type, job.vessel))?.icon ?? 'boat:sailboat') as IconName} size={12}>{jobVesselText(job)}</IconText> : null}
                  <IconText icon="map-marker-outline" size={12}>{job.location_name}</IconText>
                  <IconText icon="calendar-month-outline" size={12}>{jobPeriodText(job)}</IconText>
                  {job.contract ? <IconText icon="office-building-marker-outline" size={12}>{tr('Rad u bazi', 'Base job')}</IconText> : null}
                  <IconText icon="cash" size={12}>{formatPay(job.pay_amount, job.pay_unit)}</IconText>
                </View>
                <CondRow cabin={job.crew_cabin} food={job.food} allowance={job.food_allowance} />
                {job.notes ? <View style={{ marginTop: 8 }}><LongText text={job.notes} lines={4} style={{ color: C.muted, fontSize: 12, lineHeight: 17 }} /></View> : null}

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={{ color: C.text, fontSize: 12 }}>
                    {tr('Angažirano:', 'Hired:')} <Text style={{ fontWeight: '900' }}>{job.filled}/{job.spots}</Text>
                    {view !== 'active' ? <Text style={{ color: C.dim }}> · {tr('prijava:', 'applications:')} {total}</Text> : null}
                  </Text>
                  {phase === 'active' ? (
                    <Text style={{ color: C.amberLight, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                      ⏱ {formatCountdown(parseTs(job.expires_at) - now)}
                    </Text>
                  ) : null}
                </View>
                {phase === 'deciding' ? (
                  <Text style={{ color: C.amberLight, fontSize: 12, marginTop: 4 }}>
                    {tr('Rok za prijave je istekao. Kandidata možete prihvatiti sve do polaska.', 'The application deadline has passed. You can accept a candidate until departure.')}
                  </Text>
                ) : null}

                {apps.length > 0 || view === 'active' ? (
                  <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border }}>
                    {renderApps(job, apps, open)}
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                  {open && job.status === 'active' && props.onEdit ? <Btn title={tr('Uredi', 'Edit')} icon="pencil-outline" small variant="ghost" onPress={() => editJob(job)} /> : null}
                  {open ? <Btn title={tr('Završi oglas', 'Finish job')} icon="flag-checkered" small variant="ghost" onPress={() => finish(job)} /> : null}
                  {!open ? <Btn title={tr('Objavi ponovno', 'Post again')} icon="repeat" small variant={view === 'filled' ? 'ghost' : 'primary'} onPress={() => props.onRepost(job)} /> : null}
                </View>
              </Card>
            );
          })}
      <ReportModal target={report} onClose={() => setReport(null)} />
      <WorkerProfileModal worker={profileOf} onClose={() => setProfileOf(null)} />
    </Screen>
  );
}
