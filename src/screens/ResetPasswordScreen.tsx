import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { supabase } from '../supabase';
import { Btn, Field, Screen } from '../components';
import { C } from '../theme';
import { errorText } from '../utils';
import { IconText } from '../icons';

function translate(msg: string): string {
  if (/expired|invalid/i.test(msg)) return 'Kod nije ispravan ili je istekao. Zatražite novi kod.';
  if (/rate limit|too many|seconds/i.test(msg)) return 'Previše pokušaja. Pričekajte minutu pa pokušajte ponovno.';
  if (/not authorized/i.test(msg)) return 'Slanje e-maila još nije podešeno na serveru (SMTP). Javite se administratoru.';
  if (/same.*password|different from the old/i.test(msg)) return 'Nova lozinka mora biti drugačija od stare.';
  return msg;
}

// Zaboravljena lozinka: e-mail -> 6-znamenkasti kod -> nova lozinka (bez linkova, sve u aplikaciji)
export default function ResetPasswordScreen(props: { initialEmail: string; onBack: () => void }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(props.initialEmail);
  const [code, setCode] = useState('');
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const mail = email.trim().toLowerCase();
    if (!mail.includes('@')) return Alert.alert('Upišite e-mail kojim se prijavljujete.');
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(mail);
    setBusy(false);
    if (error) return Alert.alert('Kod nije poslan', translate(errorText(error)));
    setEmail(mail);
    setStep('code');
  }

  async function savePassword() {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) return Alert.alert('Upišite kod iz e-maila (samo brojke).');
    if (pass1.length < 6) return Alert.alert('Nova lozinka mora imati barem 6 znakova.');
    if (pass1 !== pass2) return Alert.alert('Lozinke se ne podudaraju.');
    setBusy(true);
    // 1) provjera koda -> korisnik je prijavljen; 2) postavljanje nove lozinke
    const v = await supabase.auth.verifyOtp({ email, token, type: 'recovery' });
    if (v.error) {
      setBusy(false);
      return Alert.alert('Kod nije prihvaćen', translate(errorText(v.error)));
    }
    const u = await supabase.auth.updateUser({ password: pass1 });
    setBusy(false);
    if (u.error) {
      Alert.alert('Prijavljeni ste, ali lozinka nije promijenjena', translate(errorText(u.error)) + '\n\nPromijenite je u Profil → Privatnost i račun.');
    } else {
      Alert.alert('Lozinka je promijenjena', 'Prijavljeni ste s novom lozinkom.');
    }
  }

  return (
    <Screen>
      <View style={{ marginTop: 30, marginBottom: 20 }}>
        <IconText icon="key-outline" color={C.text} size={22} bold>Nova lozinka</IconText>
        <Text style={{ color: C.muted, marginTop: 6, lineHeight: 20 }}>
          {step === 'email'
            ? 'Upišite e-mail kojim se prijavljujete. Poslat ćemo vam kod za postavljanje nove lozinke.'
            : `Poslali smo kod na ${email}. Provjerite i mapu neželjene pošte (spam).`}
        </Text>
      </View>

      {step === 'email' ? (
        <>
          <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="vas@email.com" />
          <Btn title="Pošalji kod" onPress={sendCode} loading={busy} style={{ marginTop: 8 }} />
        </>
      ) : (
        <>
          <Field label="Kod iz e-maila" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={10} placeholder="123456" />
          <Field label="Nova lozinka" value={pass1} onChangeText={setPass1} secureTextEntry placeholder="najmanje 6 znakova" />
          <Field label="Ponovite novu lozinku" value={pass2} onChangeText={setPass2} secureTextEntry />
          <Btn title="Spremi novu lozinku" onPress={savePassword} loading={busy} style={{ marginTop: 8 }} />
          <Btn title="Pošalji novi kod" variant="ghost" onPress={sendCode} disabled={busy} style={{ marginTop: 10 }} />
        </>
      )}

      <Btn title="← Natrag na prijavu" variant="ghost" onPress={props.onBack} style={{ marginTop: 24 }} />
    </Screen>
  );
}
