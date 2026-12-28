import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../../supabase';
import { tr } from '../../i18n';
import { TabBar, useToast } from '../../components';
import { getMyLocationDetailed, LatLng, LocFail } from '../../location';
import { locationListeners } from '../../privacy';
import FeedScreen from './FeedScreen';
import ApplicationsScreen from './ApplicationsScreen';
import LicencesScreen from './LicencesScreen';
import WorkerProfileScreen from './WorkerProfileScreen';
import { useNotificationTap } from '../../push';

export type Focus = { id: string; n: number } | null;

type Tab = 'feed' | 'apps' | 'licences' | 'profile';

export default function WorkerApp(props: { userId: string }) {
  const [tab, setTab] = useState<Tab>('feed');
  const [refreshKey, setRefreshKey] = useState(0);
  const [news, setNews] = useState(0);
  const [loc, setLoc] = useState<LatLng | null>(null);
  const [locAsked, setLocAsked] = useState(false);
  // zašto trenutna lokacija nije dobivena; 'stored' = koristimo zadnju spremljenu
  const [locFail, setLocFail] = useState<LocFail | 'stored' | null>(null);
  const toast = useToast();
  // dodir na obavijest: otvori karticu i stavku na koju se obavijest odnosi
  const [focusJob, setFocusJob] = useState<Focus>(null);
  const [focusRating, setFocusRating] = useState<Focus>(null);
  const [tapN, setTapN] = useState(0);
  useNotificationTap((d) => {
    const n = tapN + 1;
    setTapN(n);
    if (d.type === 'job' || d.type === 'reopened') {
      setFocusJob(d.job_id ? { id: d.job_id, n } : null);
      setTab('feed');
    } else if (d.type === 'accepted' || d.type === 'rejected' || d.type === 'closed' || d.type === 'job_edited') {
      setFocusJob(d.job_id ? { id: d.job_id, n } : null);
      setTab('apps'); setNews(0);
    } else if (d.type === 'rating') {
      setFocusJob(d.job_id ? { id: d.job_id, n } : null);
      setFocusRating(d.application_id ? { id: d.application_id, n } : null);
      setTab('apps'); setNews(0);
    } else if (d.type === 'doc_expired' || d.type === 'doc_expiring') {
      setTab('licences');
    }
  });

  // LOKACIJA: spremamo zadnju poznatu lokaciju da obavijesti stižu za ponude u krugu 30 km
  const updateLocation = useCallback(async () => {
    // korisnik je u Profilu → Privatnost možda isključio korištenje lokacije
    const { data: w } = await supabase.from('worker_profiles').select('share_location, lat, lng').eq('user_id', props.userId).maybeSingle();
    if (w && w.share_location === false) {
      setLocAsked(true);
      setLoc(null);
      setLocFail(null);
      return;
    }
    const r = await getMyLocationDetailed();
    setLocAsked(true);
    if (r.loc) {
      setLoc(r.loc); setLocFail(null);
      await supabase.from('worker_profiles').update({ lat: r.loc.lat, lng: r.loc.lng }).eq('user_id', props.userId);
    } else if (r.fail === 'unavailable' && w?.lat != null && w?.lng != null) {
      // mobitel trenutno ne zna gdje je -> zadnja spremljena (približna) lokacija
      setLoc({ lat: Number(w.lat), lng: Number(w.lng) }); setLocFail('stored');
    } else {
      setLoc(null); setLocFail(r.fail);
    }
  }, [props.userId]);

  useEffect(() => { updateLocation(); }, [updateLocation]);
  // lokacija uključena/isključena u izborniku gore desno -> osvježi ponude
  useEffect(() => {
    locationListeners.add(updateLocation);
    return () => { locationListeners.delete(updateLocation); };
  }, [updateLocation]);

  // REAL-TIME: kad poslodavac odgovori na moju prijavu, javi odmah (na bilo kojem ekranu)
  useEffect(() => {
    const channel = supabase
      .channel(`my-apps-${props.userId}`)
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'applications', filter: `worker_id=eq.${props.userId}` },
        (payload) => {
          const status = (payload.new as { status?: string }).status;
          if (status === 'accepted') {
            toast(tr('Prihvaćeni ste! Kontakt poslodavca je pod „Prijave".', 'You have been accepted! The employer’s contact is under “Applications”.'));
            setNews((n) => n + 1);
          } else if (status === 'rejected') {
            toast(tr('Poslodavac je odabrao drugog kandidata.', 'The employer chose another candidate.'));
          }
          setRefreshKey((k) => k + 1);
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [props.userId, toast]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'feed' && <FeedScreen key={`feed-${tapN}`} focusJob={focusJob?.id} userId={props.userId} loc={loc} locAsked={locAsked} locFail={locFail} onRequestLocation={updateLocation} />}
        {tab === 'apps' && <ApplicationsScreen key={`apps-${tapN}`} userId={props.userId} refreshKey={refreshKey} focusJob={focusJob?.id} focusRating={focusRating?.id} />}
        {tab === 'licences' && <LicencesScreen userId={props.userId} />}
        {tab === 'profile' && <WorkerProfileScreen userId={props.userId} refreshKey={refreshKey} onLocationChanged={updateLocation} />}
      </View>
      <TabBar
        tabs={[
          { id: 'apps', label: tr('Prijave', 'Applications'), icon: 'compass-outline', badge: news },
          { id: 'feed', label: tr('Ponude', 'Offers'), icon: 'lighthouse', center: 'sky' },
          { id: 'licences', label: tr('Dokumenti', 'Documents'), icon: 'certificate-outline' },
          { id: 'profile', label: tr('Profil', 'Profile'), icon: 'anchor' },
        ]}
        active={tab}
        onChange={(t) => { setTab(t); setFocusJob(null); setFocusRating(null); if (t === 'apps') setNews(0); }}
      />
    </View>
  );
}
