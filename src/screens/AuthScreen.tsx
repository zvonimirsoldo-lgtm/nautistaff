import React, { useState } from 'react';
import { Platform, View, Image, Pressable, ScrollView, Linking } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { supabase } from '../supabase';
import { Btn, Chips, Field, Screen } from '../components';
import { C } from '../theme';
import { errorText } from '../utils';
import { Icon } from '../icons';
import { LangToggle, tr, useLang } from '../i18n';
import ResetPasswordScreen from './ResetPasswordScreen';
import { APK_URL, IOS_URL } from '../config';
import { IconName } from '../icons';

// Ulaz u aplikaciju: početni ekran (logo + Prijava / Registracija + HR|EN) -> obrazac
export default function AuthScreen() {
  useLang();   // osvježi tekstove kad se promijeni jezik
  const [mode, setMode] = useState<'welcome' | 'login' | 'register'>('welcome');
  const [role, setRole] = useState<'worker' | 'employer'>(Platform.OS === 'web' ? 'employer' : 'worker');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function submit() {
    const mail = email.trim().toLowerCase();
    if (!mail.includes('@')) return Alert.alert(tr('Provjerite e-mail adresu.', 'Please check your e-mail address.'));
    if (password.length < 6) return Alert.alert(tr('Lozinka mora imati barem 6 znakova.', 'The password must be at least 6 characters long.'));
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (error) throw error;
      } else {
        if (fullName.trim().length < 2) {
          Alert.alert(role === 'worker'
            ? tr('Upišite ime i prezime.', 'Please enter your full name.')
            : tr('Upišite ime kontakt osobe.', 'Please enter the contact person’s name.'));
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { data: { role, full_name: fullName.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          Alert.alert(tr('Potvrdite e-mail', 'Confirm your e-mail'),
            tr('Poslali smo vam link za potvrdu. Kliknite ga pa se prijavite.', 'We have sent you a confirmation link. Click it, then log in.'));
          setMode('login');
        }
      }
    } catch (e) {
      Alert.alert(tr('Greška', 'Error'), translate(errorText(e)));
    } finally {
      setBusy(false);
    }
  }

  if (resetting) {
    return (
      <ResetPasswordScreen initialEmail={email.trim()} onBack={() => setResetting(false)} />
    );
  }

  // ---------- POČETNI EKRAN ----------
  if (mode === 'welcome') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ flexGrow: 1, padding: 20 }}>
        <View style={{ alignItems: 'flex-end' }}><LangToggle /></View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 30 }}>
          <View style={{
            width: 120, height: 120, borderRadius: 30, backgroundColor: C.bar, borderWidth: 1, borderColor: C.border,
            alignItems: 'center', justifyContent: 'center',
            shadowColor: C.sky, shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 0 }, elevation: 8,
          }}>
            <Image source={require('../../assets/header-logo.png')} style={{ width: 62, height: 76 }} resizeMode="contain" />
          </View>
          <Text style={{ color: C.text, fontSize: 32, fontWeight: '900', marginTop: 20, textAlign: 'center' }}>
            NautiStaff <Text style={{ color: C.sky }}>Live</Text>
          </Text>
          <Text style={{ color: C.muted, marginTop: 6, fontSize: 15, textAlign: 'center' }}>
            {tr('Zapošljavanje posade u stvarnom vremenu', 'Real-time crew hiring')}
          </Text>
          <Text style={{ color: C.dim, marginTop: 4, fontSize: 12, textAlign: 'center' }}>
            {tr('Posada · skiperi · hostese · baze', 'Crew · skippers · hostesses · bases')}
          </Text>
        </View>
        <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 12, marginBottom: 12 }}>
          <Btn title={tr('Prijava', 'Log in')} onPress={() => setMode('login')} />
          <Btn title={tr('Registracija', 'Sign up')} variant="ghost" onPress={() => setMode('register')} />
          {Platform.OS !== 'web' ? <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 10 }}>nautistaff.com</Text> : null}
        </View>
        {Platform.OS === 'web' ? <AboutBlock /> : null}
      </ScrollView>
    );
  }

  // ---------- OBRAZAC: PRIJAVA / REGISTRACIJA ----------
  const isLogin = mode === 'login';
  return (
    <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <Pressable onPress={() => setMode('welcome')} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
            <Icon name="arrow-left" size={20} color={C.muted} />
            <Text style={{ color: C.muted, fontWeight: '700' }}>{tr('Natrag', 'Back')}</Text>
          </Pressable>
          <LangToggle small />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, marginBottom: 18 }}>
          <View style={{ width: 48, height: 48, borderRadius: 13, backgroundColor: C.bar, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={require('../../assets/header-logo.png')} style={{ width: 26, height: 32 }} resizeMode="contain" />
          </View>
          <Text style={{ color: C.text, fontSize: 24, fontWeight: '900', flexShrink: 1 }}>
            {isLogin ? tr('Prijava', 'Log in') : tr('Registracija', 'Sign up')}
          </Text>
        </View>

        {!isLogin && (
          <>
            <Chips
              label={tr('Ja sam', 'I am')}
              options={[
                { value: 'worker', label: tr('Posada / tražim posao', 'Crew / looking for work'), icon: 'anchor' },
                { value: 'employer', label: tr('Poslodavac / čarter', 'Employer / charter'), icon: 'ship-wheel' },
              ]}
              value={role}
              onChange={setRole}
            />
            <Field
              label={role === 'worker' ? tr('Ime i prezime', 'Full name') : tr('Kontakt osoba', 'Contact person')}
              value={fullName}
              onChangeText={setFullName}
              placeholder={tr('npr. Marko Horvat', 'e.g. Mark Smith')}
            />
          </>
        )}

        <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder={tr('vas@email.com', 'you@email.com')} />
        <Field label={tr('Lozinka', 'Password')} value={password} onChangeText={setPassword} secureTextEntry placeholder={tr('najmanje 6 znakova', 'at least 6 characters')} />

        <Btn title={isLogin ? tr('Prijavi se', 'Log in') : tr('Registriraj se', 'Create account')} onPress={submit} loading={busy} style={{ marginTop: 8 }} />
        {isLogin ? (
          <Text onPress={() => setResetting(true)} style={{ color: C.sky, textAlign: 'center', marginTop: 16, fontWeight: '700' }}>
            {tr('Zaboravili ste lozinku?', 'Forgot your password?')}
          </Text>
        ) : null}
        <Text style={{ color: C.dim, textAlign: 'center', marginTop: 22 }}>
          {isLogin ? tr('Nemate račun? ', 'No account yet? ') : tr('Već imate račun? ', 'Already have an account? ')}
          <Text onPress={() => setMode(isLogin ? 'register' : 'login')} style={{ color: C.sky, fontWeight: '700' }}>
            {isLogin ? tr('Registracija', 'Sign up') : tr('Prijava', 'Log in')}
          </Text>
        </Text>
      </Screen>
  );
}

function translate(msg: string): string {
  if (msg.includes('Invalid login credentials')) return tr('Pogrešan e-mail ili lozinka.', 'Wrong e-mail or password.');
  if (msg.includes('already registered')) return tr('Ovaj e-mail je već registriran. Prijavite se.', 'This e-mail is already registered. Please log in.');
  if (msg.includes('Email not confirmed')) return tr('E-mail još nije potvrđen. Provjerite poštu.', 'Your e-mail is not confirmed yet. Please check your inbox.');
  return msg;
}

// v2.53.1: kratko "O aplikaciji" ispod gumba – samo na webu (posjetitelji s društvenih mreža)
function AboutCard(props: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 220, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Icon name={props.icon} size={20} color={C.sky} style={{ marginRight: 8 }} />
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>{props.title}</Text>
      </View>
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 20 }}>{props.children}</Text>
    </View>
  );
}

function StoreBtn(props: { icon: IconName; label: string; url: string }) {
  return (
    <Pressable onPress={() => Linking.openURL(props.url).catch(() => {})}
      style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 }}>
      <Icon name={props.icon} size={18} color={C.text} style={{ marginRight: 6 }} />
      <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>{props.label}</Text>
    </Pressable>
  );
}

function AboutBlock() {
  const link = (label: string, path: string) => (
    <Text onPress={() => Linking.openURL(`https://nautistaff.com/${path}`).catch(() => {})} style={{ color: C.dim, fontSize: 12, textDecorationLine: 'underline' }}>{label}</Text>
  );
  return (
    <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', marginTop: 28, paddingTop: 24, borderTopWidth: 1, borderTopColor: C.border }}>
      <Text style={{ color: C.text, fontSize: 21, fontWeight: '900', textAlign: 'center' }}>
        {tr('Posada za vaše plovilo – brzo i na jednom mjestu', 'Crew for your boat – fast and in one place')}
      </Text>
      <Text style={{ color: C.muted, fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 8, maxWidth: 620, alignSelf: 'center' }}>
        {tr('NautiStaff Live povezuje čarter kompanije, baze i vlasnike plovila sa skiperima, hostesama i ostalom posadom na cijeloj hrvatskoj obali. Objavite oglas – prijave stižu brzo.',
          'NautiStaff Live connects charter companies, bases and boat owners with skippers, hostesses and other crew along the whole Croatian coast. Post a job – applications arrive fast.')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 18 }}>
        <AboutCard icon="account-outline" title={tr('Za posadu', 'For crew')}>
          {tr('Profil s licencama, iskustvom i jezicima. Ponude u vašoj blizini ili na cijelom Jadranu, prijava jednim dodirom i obavijest čim vas prihvate.',
            'A profile with your licences, experience and languages. Jobs near you or along the whole Adriatic, apply with one tap and get notified as soon as you are accepted.')}
        </AboutCard>
        <AboutCard icon="ship-wheel" title={tr('Za poslodavce', 'For employers')}>
          {tr('Oglas za minutu – za svoju okolicu ili cijeli Jadran. Prijave s profilima, dokumentima i ocjenama na jednom mjestu.',
            'A job post in a minute – for your area or the whole Adriatic. Applications with profiles, documents and ratings in one place.')}
        </AboutCard>
        <AboutCard icon="format-list-numbered" title={tr('Kako radi', 'How it works')}>
          {tr('1. Besplatna registracija\n2. Oglas ili profil\n3. Prijava, prihvat i dogovor', '1. Free sign-up\n2. Job post or profile\n3. Apply, accept and agree')}
        </AboutCard>
      </View>
      <View style={{ alignItems: 'center', marginTop: 18 }}>
        <View style={{ borderWidth: 1, borderColor: C.sky, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Text style={{ color: C.skyText, fontSize: 13, fontWeight: '700' }}>{tr('Sezona 2027. besplatna za sve', 'Season 2027 free for everyone')}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 14 }}>
          <StoreBtn icon="apple" label="App Store" url={IOS_URL} />
          <StoreBtn icon="google-play" label="Google Play" url={APK_URL} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 16, marginBottom: 8 }}>
          {link(tr('Podrška', 'Support'), 'podrska.html')}
          {link(tr('Privatnost', 'Privacy'), 'privatnost.html')}
          {link(tr('Uvjeti korištenja', 'Terms of use'), 'uvjeti.html')}
          <Text style={{ color: C.dim, fontSize: 12 }}>© NautiStaff Live</Text>
        </View>
      </View>
    </View>
  );
}
