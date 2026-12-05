import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { IconName, IconText } from '../../icons';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Empty, Screen, Title, VerifiedBadge, SegmentTabs } from '../../components';
import ContactBox from '../../contact';
import { openStored } from '../../files';
import { C } from '../../theme';
import { errorText, formatCountdown, formatPay, formatRange, one, parseTs, useNow } from '../../utils';
import type { RepostData } from './PostJobScreen';
import ReportModal, { ReportTarget } from '../../report';

type Applicant = {
  id: string;
  worker_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed' | 'quit';
  created_at: string;
  profiles: {
    full_name: string;
    worker_profiles: WP | WP[] | null;
  } | null;
};
type WP = { title: string; rating: number | null; verified: boolean; languages: string; experience_years: number | null; cv_path: string | null; quit_count: number | null };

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

export default function MyJobsScreen(props: {
  companyId: string; companyName: string; refreshKey: number; onRepost: (job: RepostData) => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<Group>('active');
  const [report, setReport] = useState<ReportTarget>(null);
  const now = useNow(1000);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('jobs')
      .select(`id, title, category, vessel, location_name, lat, lng, start_at, end_at, duration, licence, tips, is_live,
               pay_amount, pay_unit, spots, filled, status, expires_at, is_vip,
               vessel_id, vessel_type, vessel_length, vessel_guests, crew_cabin, food, food_allowance, contact_id,
               applications(id, worker_id, status, created_at, profiles(full_name, worker_profiles(title, rating, verified, languages, experience_years, cv_path, quit_count)))`)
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

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
      <Title>Moji oglasi · {props.companyName}</Title>
      <SegmentTabs
        options={[
          { value: 'active', label: 'Aktivni', icon: 'access-point', count: active.length },
          { value: 'filled', label: 'Popunjeni', icon: 'anchor', count: filledJobs.length },
          { value: 'archive', label: 'Arhiva', icon: 'treasure-chest-outline', count: archive.length },
        ]}
        value={view}
        onChange={setView}
      />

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
                  <IconText icon="map-marker-outline" size={12}>{job.location_name}</IconText>
                  <IconText icon="calendar-month-outline" size={12}>{formatRange(job.start_at, job.end_at)}</IconText>
                  <IconText icon="cash" size={12}>{formatPay(job.pay_amount, job.pay_unit)}</IconText>
                </View>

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
                    <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800', marginBottom: 6 }}>
                      {view === 'active' ? `KANDIDATI (${apps.length})` : 'ANGAŽIRANA POSADA'}
                    </Text>
                    {apps.length === 0
                      ? <Text style={{ color: C.dim, fontSize: 12 }}>{open ? 'Čekamo prve kandidate… stižu automatski.' : 'Nije bilo prijava.'}</Text>
                      : apps.map((a) => {
                          const wp = one(a.profiles?.worker_profiles);
                          const dim = a.status === 'rejected' || a.status === 'cancelled' || a.status === 'closed' || a.status === 'quit';
                          return (
                            <View key={a.id} style={{
                              backgroundColor: C.bg, borderColor: C.border, borderWidth: 1, borderRadius: 12,
                              padding: 10, marginBottom: 6, opacity: dim ? 0.5 : 1,
                            }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <Text style={{ color: C.text, fontWeight: '800' }}>{a.profiles?.full_name || 'Kandidat'}</Text>
                                {wp?.verified ? <VerifiedBadge small /> : null}
                              </View>
                              <Text style={{ color: C.muted, fontSize: 12 }}>
                                {wp?.title || 'Profil nije ispunjen'}
                                {wp?.experience_years != null ? ` · ${wp.experience_years} god. iskustva` : ''}
                                {wp?.rating ? ` · ★ ${wp.rating}` : ''}
                              </Text>
                              {wp?.languages ? <IconText icon="translate" iconColor={C.dim} color={C.dim} size={12}>{wp.languages}</IconText> : null}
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
                              <Pressable
                                onPress={() => setReport({ userId: a.worker_id, label: `Kandidat: ${a.profiles?.full_name ?? ''}` })}
                                hitSlop={8} style={{ marginTop: 6, alignSelf: 'flex-end' }}
                              >
                                <IconText icon="flag-outline" iconColor={C.dim} color={C.dim} size={11}>Prijavi korisnika</IconText>
                              </Pressable>
                            </View>
                          );
                        })}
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
    </Screen>
  );
}
