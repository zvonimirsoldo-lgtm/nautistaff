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
import { APK_URL, IOS_URL } from './src/config';
import { NotificationsBell } from './src/notifications';
import { logout, registerForPush } from './src/push';
import { useAutoUpdate, versionLabel } from './src/updates';
import StatsModal from './src/screens/StatsScreen';
import { supabase } from './src/supabase';
import { TermsGate } from './src/privacy';
import { TERMS_VERSION } from './src/legal';
import { C, getThemeMode, loadTheme, onThemeMode, ThemeMode } from './src/theme';
import AuthScreen from './src/screens/AuthScreen';
import { loadLang, tr, useLang } from './src/i18n';
import WorkerApp from './src/screens/worker/WorkerApp';
import EmployerApp from './src/screens/employer/EmployerApp';
import AdminApp from './src/screens/admin/AdminApp';
import { Icon } from './src/icons';

// hvatanje rušenja (samo aplikacija na mobitelu, verzija 1.1.0+)
initSentry();

export default function App() {
  // font Inter se učita prije prvog prikaza (najviše 2,5 s; ako ne uspije, ostaje sistemski font)
  const [fontsDone, setFontsDone] = useState(false);
  // tema (svijetla/tamna): promjena ponovno iscrta sve ispod prijave (ključ = tema)
  const [mode, setMode] = useState<ThemeMode>(getThemeMode());
  useEffect(() => onThemeMode(setMode), []);
  useEffect(() => {
    const t = setTimeout(() => setFontsDone(true), 2500);
    Promise.all([loadFonts(), loadLang(), loadTheme()]).finally(() => { clearTimeout(t); setFontsDone(true); });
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
          <SafeAreaView key={mode} style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
            <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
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
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: C.bg, opacity: 0.96, alignItems: 'center', justifyContent: 'center', zIndex: 200 }}>
      <ActivityIndicator color={C.sky} size="large" />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, marginTop: 14 }}>{tr('Instalira se nova verzija…', 'Installing a new version…')}</Text>
      <Text style={{ color: C.muted, marginTop: 4 }}>{tr('Traje nekoliko sekundi.', 'This takes a few seconds.')}</Text>
    </View>
  );
}

function Header() {
  const { profile } = useAuth();
  useLang();   // tekstovi u zaglavlju i izborniku na odabranom jeziku
  const [statsOpen, setStatsOpen] = useState(false);
  const wide = useWideWeb();   // web na računalu: profil (odjava, privatnost) gore desno
  if (!profile) return null;
  const canStats = profile.role === 'admin' || profile.can_view_stats;
  return (
    <View style={{
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.bar, borderBottomWidth: 1, borderBottomColor: C.border,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginRight: 8 }}>
        {/* znak: sidro sa signalom (isti kao ikona aplikacije) */}
        <Image source={require('./assets/header-logo.png')} style={{ width: 26, height: 32, marginRight: 8 }} resizeMode="contain" />
        <Text numberOfLines={1} style={{ color: C.text, fontWeight: '800', fontSize: 17, flexShrink: 1 }}>NautiStaff <Text style={{ color: C.sky }}>Live</Text></Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* računalo (web): oznaka tvrtke i statistika gore; mobitel: obje u izborniku profila */}
        {profile.role === 'employer' && wide ? <View style={{ marginRight: 10 }}><CompanyBadge ownerId={profile.id} /></View> : null}
        {canStats && wide ? (
          <Pressable onPress={() => setStatsOpen(true)} style={{ paddingHorizontal: 10, paddingVertical: 4, marginRight: 8, borderRadius: 10, borderWidth: 1, borderColor: C.border }}>
            <Icon name="chart-bar" size={18} color={C.sky} />
          </Pressable>
        ) : null}
        {/* zvonce: popis obavijesti (posada i poslodavac) */}
        {profile.role !== 'admin' ? <NotificationsBell userId={profile.id} /> : null}
        {/* profil gore desno za sve uloge: Privatnost i račun, dojmovi, Odjava, verzija */}
        <ProfileMenu onStats={canStats && !wide ? () => setStatsOpen(true) : undefined} />
      </View>
      {canStats ? <StatsModal visible={statsOpen} onClose={() => setStatsOpen(false)} /> : null}
    </View>
  );
}

function Root() {
  const { session, profile, loading, profileError, reloadProfile } = useAuth();
  const lang = useLang();   // promjena jezika: prijavljeni dio aplikacije se iscrta ispočetka na novom jeziku

  // PUSH: nakon prijave registriramo ovaj mobitel za obavijesti
  useEffect(() => {
    if (profile?.id) registerForPush();
  }, [profile?.id]);
  useEffect(() => { sentryRole(profile?.role); }, [profile?.role]);

  // JEZIK OBAVIJESTI (v2.51): baza šalje push i zvonce na jeziku koji je korisnik odabrao u aplikaciji
  useEffect(() => {
    if (profile?.id && profile.role !== 'admin') supabase.rpc('set_my_language', { p_lang: lang }).then(() => {}, () => {});
  }, [profile?.id, lang]);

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
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '800', marginBottom: 8 }}>{tr('Profil se ne može učitati', 'The profile cannot be loaded')}</Text>
        <Text style={{ color: C.muted, marginBottom: 16 }}>{profileError ?? tr('Učitavanje…', 'Loading…')}</Text>
        <Btn title={tr('Pokušaj ponovno', 'Try again')} onPress={reloadProfile} />
        <Btn title={tr('Odjava', 'Log out')} variant="ghost" onPress={logout} style={{ marginTop: 10 }} />
      </View>
    );
  }

  // PRAVNO: bez prihvaćenih (aktualnih) uvjeta nema ulaska u aplikaciju
  if (profile.terms_version !== TERMS_VERSION) return <TermsGate />;

  // key={userId} osigurava čisti početak kad se na istom mobitelu prijavi drugi korisnik
  // key={userId + jezik}: čisti početak kad se prijavi drugi korisnik ili promijeni jezik
  const k = `${profile.id}-${lang}`;
  if (profile.role === 'admin') return <AdminApp key={k} />;
  if (profile.role === 'employer') return <EmployerApp key={k} userId={profile.id} />;
  // posada na webu (npr. iPhone u Safariju): cijela aplikacija + napomena o mobilnoj aplikaciji
  if (Platform.OS === 'web') return <View style={{ flex: 1 }}><WorkerWebBanner /><WorkerApp key={k} userId={profile.id} /></View>;
  return <WorkerApp key={k} userId={profile.id} />;
}

// Posada na webu nema push obavijesti -> kratka napomena (može se zatvoriti, pamti se u pregledniku)
function WorkerWebBanner() {
  const [hidden, setHidden] = useState(() => {
    try { return typeof window !== 'undefined' && window.localStorage.getItem('ns.webBanner') === '1'; } catch { return false; }
  });
  if (hidden) return null;
  const close = () => { try { window.localStorage.setItem('ns.webBanner', '1'); } catch {} setHidden(true); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Icon name="cellphone-message" size={20} color={C.sky} />
      <Text style={{ color: C.muted, fontSize: 12, flex: 1, lineHeight: 17 }}>
        {tr('Na webu nema trenutnih obavijesti o novim ponudama – provjerite zvonce. Za obavijesti koristite aplikaciju: ', 'The website has no instant notifications about new jobs – check the bell. For notifications use the app: ')}
        <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }} onPress={() => Linking.openURL(IOS_URL)}>iPhone</Text>
        {' · '}
        <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }} onPress={() => Linking.openURL(APK_URL)}>Android</Text>
      </Text>
      <Pressable onPress={close} hitSlop={10} accessibilityLabel={tr('Zatvori', 'Close')}><Icon name="close" size={18} color={C.dim} /></Pressable>
    </View>
  );
}

