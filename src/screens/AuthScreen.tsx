import React, { useState } from 'react';
import { Platform, View, Image, Pressable, ScrollView } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { supabase } from '../supabase';
import { Btn, Chips, Field, Screen } from '../components';
import { C } from '../theme';
import { errorText } from '../utils';
import { Icon } from '../icons';
import { LangToggle, tr, useLang } from '../i18n';
import ResetPasswordScreen from './ResetPasswordScreen';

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
            width: 120, height: 120, borderRadius: 30, backgroundColor: '#0b1a33', borderWidth: 1, borderColor: C.border,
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
          <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 10 }}>nautistaff.com</Text>
        </View>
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
          <View style={{ width: 48, height: 48, borderRadius: 13, backgroundColor: '#0b1a33', borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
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
