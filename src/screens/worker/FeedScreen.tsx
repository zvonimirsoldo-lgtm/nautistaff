import React, { useCallback, useEffect, useState } from 'react';
import { blockListeners } from '../../blocks';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Chips, Empty, Screen, useToast } from '../../components';
import { LatLng, LocFail, openAppSettings } from '../../location';
import { C } from '../../theme';
import { CATEGORIES, errorText, parseTs, useNow } from '../../utils';
import JobCard, { FeedJob } from '../JobCard';
import { tr } from '../../i18n';
import { useMyLangs } from '../../languages';
import ReportModal, { ReportTarget } from '../../report';
import { IconText } from '../../icons';

const RADII = () => [
  { value: 0, label: tr('Cijeli Jadran', 'Whole Adriatic') },
  { value: 30, label: tr('do 30 km', 'up to 30 km') },
  { value: 60, label: tr('do 60 km', 'up to 60 km') },
  { value: 100, label: tr('do 100 km', 'up to 100 km') },
];

export default function FeedScreen(props: {
  userId: string; loc: LatLng | null; locAsked: boolean; locFail?: LocFail | 'stored' | null; onRequestLocation: () => void; focusJob?: string | null;
}) {
  const [jobs, setJobs] = useState<FeedJob[]>([]);
  const myLangs = useMyLangs(props.userId);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cat, setCat] = useState('all');
  const [radius, setRadius] = useState(0);
  const [applying, setApplying] = useState<string | null>(null);
  const [report, setReport] = useState<ReportTarget>(null);
  const now = useNow(1000);
  const toast = useToast();
  const { loc } = props;

  const load = useCallback(async (): Promise<FeedJob[]> => {
    const { data, error } = await supabase.rpc('live_feed', {
      p_lat: loc?.lat ?? null,
      p_lng: loc?.lng ?? null,
      p_radius_km: loc && radius > 0 ? radius : null,
    });
    setLoading(false);
    if (error) {
      toast(tr('Greška pri učitavanju: ', 'Loading error: ') + error.message);
      return [];
    }
    const list = (data ?? []) as FeedJob[];
    setJobs(list);
    return list;
  }, [toast, loc, radius]);

  // blokirali ste tvrtku (npr. iz njezina profila) → njezini oglasi nestaju s popisa
  useEffect(() => { const f = () => { load(); }; blockListeners.add(f); return () => { blockListeners.delete(f); }; }, [load]);

  useEffect(() => {
    load();
    // REAL-TIME: svaka nova ili promijenjena ponuda odmah osvježava popis
    const channel = supabase
      .channel(`feed-${props.userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'jobs' }, async (payload) => {
        const id = (payload.new as { id?: string }).id;
        const list = await load();
        // javimo samo za ponude koje su u mom krugu i ne preklapaju se s mojim zauzetim terminom
        const job = list.find((x) => x.id === id);
        if (job && !job.conflict) toast(tr(`Nova ponuda: ${job.title} (${job.location_name})`, `New offer: ${job.title} (${job.location_name})`));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs' }, () => load())
      .subscribe();
    const backup = setInterval(load, 60000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(backup);
    };
  }, [load, props.userId, toast]);

  async function apply(job: FeedJob) {
    setApplying(job.id);
    const { error } = await supabase.rpc('apply_to_job', { p_job_id: job.id });
    setApplying(null);
    if (error) Alert.alert(tr('Prijava nije uspjela', 'Application failed'), errorText(error));
    else toast(tr(`Prijava poslana: ${job.title}`, `Application sent: ${job.title}`));
    load();
  }

  // aktivne ponude (dok traje rok) + nedavno popunjene (prigušene, na dnu)
  const missingShown = React.useRef(false);
  useEffect(() => {
    if (loading || !props.focusJob || missingShown.current) return;
    missingShown.current = true;
    if (!jobs.some((j) => j.id === props.focusJob)) toast(tr('Taj oglas više nije aktivan.', 'That job is no longer active.'));
  }, [loading, jobs, props.focusJob, toast]);
  const filtered = jobs.filter((j) => (j.job_status === 'filled' || parseTs(j.expires_at) > now) && (cat === 'all' || j.category === cat));
  // otvoreno dodirom na obavijest: taj oglas ide na vrh i istaknut je
  const focused = props.focusJob ? jobs.find((j) => j.id === props.focusJob) : undefined;
  const visible = focused ? [focused, ...filtered.filter((j) => j.id !== focused.id)] : filtered;
  const activeCount = visible.filter((j) => j.job_status !== 'filled').length;

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
      <Chips
        options={[{ value: 'all', label: tr('Sva zanimanja', 'All jobs') }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.name }))]}
        value={cat}
        onChange={setCat}
      />
      {loc ? (
        <>
          <Chips options={RADII()} value={radius} onChange={setRadius} />
          {props.locFail === 'stored' ? (
            <Pressable onPress={props.onRequestLocation} style={{ marginTop: -4, marginBottom: 10 }}>
              <IconText icon="map-marker-question-outline" iconColor={C.dim} color={C.dim} size={11}>
                {tr('Mobitel trenutno ne može odrediti lokaciju, pa koristimo zadnju poznatu. Dodirnite za ponovni pokušaj.', 'Your phone cannot determine its location right now, so we use the last known one. Tap to try again.')}
              </IconText>
            </Pressable>
          ) : null}
        </>
      ) : props.locAsked ? (
        <Pressable onPress={props.locFail === 'denied' ? openAppSettings : props.onRequestLocation} style={{ marginBottom: 10 }}>
          <IconText icon="map-marker-off-outline" iconColor={C.amberLight} color={C.amberLight} size={12}>
            {props.locFail === 'denied'
              ? tr('Aplikacija nema dopuštenje za lokaciju. Dodirnite ovdje → Dopuštenja → Lokacija → „Dopusti samo dok se aplikacija koristi".', 'The app has no location permission. Tap here → Permissions → Location → “Allow only while using the app”.')
              : props.locFail === 'services_off'
                ? tr('Lokacija je isključena na mobitelu. Uključite je (povucite izbornik s vrha zaslona → Lokacija), pa dodirnite ovdje.', 'Location is turned off on your phone. Turn it on (pull down from the top of the screen → Location), then tap here.')
                : props.locFail === 'unavailable'
                  ? tr('Mobitel trenutno ne može odrediti lokaciju (npr. u zatvorenom). Dodirnite za ponovni pokušaj.', 'Your phone cannot determine its location right now (e.g. indoors). Tap to try again.')
                  : tr('Lokacija nije uključena, pa ne možemo filtrirati po udaljenosti. Uključite je u Profil → Privatnost i račun, ili dodirnite za ponovni pokušaj.',
                    'Location is off, so we cannot filter by distance. Turn it on under Profile → Privacy and account, or tap to try again.')}
          </IconText>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <IconText icon="access-point" iconColor={C.red} color={C.text} size={15} bold>{tr('Live ponude', 'Live offers')}</IconText>
        <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }}>{activeCount} {tr('aktivnih', 'active')}</Text>
      </View>
      {loading ? <Empty text={tr('Učitavanje…', 'Loading…')} />
        : visible.length === 0 ? <Empty text={radius > 0 ? tr(`Nema ponuda u krugu ${radius} km. Probajte veći krug.`, `No offers within ${radius} km. Try a larger radius.`) : tr('Trenutno nema aktivnih ponuda. Nove stižu automatski.', 'No active offers right now. New ones arrive automatically.')} />
        : visible.map((j) => (
            <JobCard
              key={j.id} job={j} highlight={j.id === props.focusJob} now={now} applying={applying === j.id} onApply={() => apply(j)} myLangs={myLangs}
              onReport={() => setReport({ jobId: j.id, label: `${tr('Oglas', 'Job')}: ${j.title} (${j.company_name})` })}
            />
          ))}
      <ReportModal target={report} onClose={() => setReport(null)} />
    </Screen>
  );
}
