import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Linking, Platform, Pressable, View } from 'react-native';
import { loadFonts, Text } from './src/ui';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth';
import { ProfileMenu, useWideWeb } from './src/webui';
import CompanyBadge from './src/companyBadge';
import { initSentry, sentryRole } from './src/sentry';
import { Btn, ToastProvider } from './src/components';
import { WebDialogHost } from './src/alert';
import { APK_URL } from './src/config';
import { logout, registerForPush } from './src/push';
import { useAutoUpdate, versionLabel } from './src/updates';
import StatsModal from './src/screens/StatsScreen';
import { supabase } from './src/supabase';
import { TermsGate } from './src/privacy';
import { TERMS_VERSION } from './src/legal';
import { C } from './src/theme';
import AuthScreen from './src/screens/AuthScreen';
import WorkerApp from './src/screens/worker/WorkerApp';
import EmployerApp from './src/screens/employer/EmployerApp';
import AdminApp from './src/screens/admin/AdminApp';
import { Icon } from './src/icons';

// hvatanje rušenja (samo aplikacija na mobitelu, verzija 1.1.0+)
initSentry();

export default function App() {
  // font Inter se učita prije prvog prikaza (najviše 2,5 s; ako ne uspije, ostaje sistemski font)
  const [fontsDone, setFontsDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFontsDone(true), 2500);
    loadFonts().finally(() => { clearTimeout(t); setFontsDone(true); });
    return () => clearTimeout(t);
  }, []);
  if (!fontsDone) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.sky} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ToastProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
            <StatusBar style="light" />
            <Header />
            {/* na širokom ekranu (PC) sadržaj je u sredini, ne razvučen preko cijelog monitora */}
            <MainFrame>
              <Root />
            </MainFrame>
            <UpdateOverlay />
            <WebDialogHost />
          </SafeAreaView>
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

// na širokom ekranu (PC) sadržaj je u sredini; admin dobiva širi prostor za tablicu korisnika
function MainFrame(props: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const max = Platform.OS === 'web' ? (profile?.role === 'admin' ? 1400 : 980) : undefined;
  return <View style={{ flex: 1, width: '100%', maxWidth: max, alignSelf: 'center' }}>{props.children}</View>;
}

// Dok se preuzima nova verzija, preko cijelog ekrana kratko piše da se aplikacija ažurira
function UpdateOverlay() {
  const installing = useAutoUpdate();
  if (!installing) return null;
  return (
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(2,6,23,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 200 }}>
      <ActivityIndicator color={C.sky} size="large" />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, marginTop: 14 }}>Instalira se nova verzija…</Text>
      <Text style={{ color: C.muted, marginTop: 4 }}>Traje nekoliko sekundi.</Text>
    </View>
  );
}

function Header() {
  const { profile } = useAuth();
  const [statsOpen, setStatsOpen] = useState(false);
  const wide = useWideWeb();   // web na računalu: profil (odjava, privatnost) gore desno
  if (!profile) return null;
  const isWorker = profile.role === 'worker';
  const canStats = profile.role === 'admin' || profile.can_view_stats;
  return (
    <View style={{
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#0b1a33', borderBottomWidth: 1, borderBottomColor: C.border,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* znak: sidro sa signalom (isti kao ikona aplikacije) */}
        <Image source={require('./assets/header-logo.png')} style={{ width: 26, height: 32, marginRight: 8 }} resizeMode="contain" />
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 17 }}>NautiStaff <Text style={{ color: C.sky }}>Live</Text></Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* poslodavac: ime tvrtke + OIB, klik = podaci iz Sudskog registra */}
        {profile.role === 'employer' && wide ? <View style={{ marginRight: 10 }}><CompanyBadge ownerId={profile.id} /></View> : null}
        {canStats ? (
          <Pressable onPress={() => setStatsOpen(true)} style={{ paddingHorizontal: 10, paddingVertical: 4, marginRight: 8, borderRadius: 10, borderWidth: 1, borderColor: C.border }}>
            <Icon name="chart-bar" size={18} color={C.sky} />
          </Pressable>
        ) : null}
        {profile.role === 'employer' && !wide ? <CompanyBadge ownerId={profile.id} /> : null}
        {/* profil (privatnost, odjava): admin uvijek, poslodavac na računalu */}
        {profile.role === 'admin' || (wide && !isWorker) ? <ProfileMenu /> : isWorker ? (
          <Text style={{ color: C.sky, fontSize: 11, fontWeight: '800' }}>POSADA</Text>
        ) : null}
      </View>
      {canStats ? <StatsModal visible={statsOpen} onClose={() => setStatsOpen(false)} /> : null}
    </View>
  );
}

function Root() {
  const { session, profile, loading, profileError, reloadProfile } = useAuth();

  // PUSH: nakon prijave registriramo ovaj mobitel za obavijesti
  useEffect(() => {
    if (profile?.id) registerForPush();
  }, [profile?.id]);
  useEffect(() => { sentryRole(profile?.role); }, [profile?.role]);

  // STATISTIKA: bilježimo zadnje korištenje i verziju (pri otvaranju i povratku, najviše svakih 30 min)
  const lastTouch = useRef(0);
  useEffect(() => {
    if (!profile?.id) return;
    const touch = () => {
      if (Date.now() - lastTouch.current < 30 * 60 * 1000) return;
      lastTouch.current = Date.now();
      supabase.rpc('touch_last_seen', { p_version: versionLabel() }).then(() => {});
    };
    touch();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') touch(); });
    return () => sub.remove();
  }, [profile?.id]);

  if (loading) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.sky} size="large" /></View>;
  }
  if (!session) return <AuthScreen />;

  if (!profile) {
    return (
      <View style={{ flex: 1, padding: 24, justifyContent: 'center' }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '800', marginBottom: 8 }}>Profil se ne može učitati</Text>
        <Text style={{ color: C.muted, marginBottom: 16 }}>{profileError ?? 'Učitavanje…'}</Text>
        <Btn title="Pokušaj ponovno" onPress={reloadProfile} />
        <Btn title="Odjava" variant="ghost" onPress={logout} style={{ marginTop: 10 }} />
      </View>
    );
  }

  // PRAVNO: bez prihvaćenih (aktualnih) uvjeta nema ulaska u aplikaciju
  if (profile.terms_version !== TERMS_VERSION) return <TermsGate />;

  // key={userId} osigurava čisti početak kad se na istom mobitelu prijavi drugi korisnik
  if (profile.role === 'admin') return <AdminApp key={profile.id} />;
  if (profile.role === 'employer') return <EmployerApp key={profile.id} userId={profile.id} />;
  if (Platform.OS === 'web') return <WorkerWebNotice />;
  return <WorkerApp key={profile.id} userId={profile.id} />;
}

// WEB je za poslodavce i admina. Posada koristi mobilnu aplikaciju (obavijesti, lokacija, odbrojavanje).
function WorkerWebNotice() {
  return (
    <View style={{ flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center' }}>
      <View style={{ maxWidth: 460, width: '100%' }}>
        <View style={{ alignItems: 'center', marginBottom: 10 }}><Icon name="cellphone" size={48} color={C.sky} /></View>
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 8 }}>Za posadu je mobilna aplikacija</Text>
        <Text style={{ color: C.muted, textAlign: 'center', lineHeight: 20, marginBottom: 18 }}>
          Web stranica je namijenjena poslodavcima. Ponude, odbrojavanje i obavijesti o novim poslovima dobivate u aplikaciji
          na mobitelu, gdje se prijavljujete istim e-mailom i lozinkom.
        </Text>
        <Btn title="Preuzmi aplikaciju za Android" onPress={() => Linking.openURL(APK_URL)} />
        <Btn title="Odjava" variant="ghost" onPress={logout} style={{ marginTop: 10 }} />
      </View>
    </View>
  );
}
