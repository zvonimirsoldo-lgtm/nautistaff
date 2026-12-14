import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { supabase } from '../supabase';
import { Btn, Field, Screen } from '../components';
import { C } from '../theme';
import { errorText } from '../utils';
import { IconText } from '../icons';
import { LangToggle, tr, useLang } from '../i18n';

function translate(msg: string): string {
  if (/expired|invalid/i.test(msg)) return tr('Kod nije ispravan ili je istekao. Zatražite novi kod.', 'The code is invalid or has expired. Request a new code.');
  if (/rate limit|too many|seconds/i.test(msg)) return tr('Previše pokušaja. Pričekajte minutu pa pokušajte ponovno.', 'Too many attempts. Wait a minute and try again.');
  if (/not authorized/i.test(msg)) return tr('Slanje e-maila još nije podešeno na serveru (SMTP). Javite se administratoru.', 'E-mail sending is not set up on the server yet (SMTP). Please contact the administrator.');
  if (/same.*password|different from the old/i.test(msg)) return tr('Nova lozinka mora biti drugačija od stare.', 'The new password must be different from the old one.');
  return msg;
}

// Zaboravljena lozinka: e-mail -> 6-znamenkasti kod -> nova lozinka (bez linkova, sve u aplikaciji)
export default function ResetPasswordScreen(props: { initialEmail: string; onBack: () => void }) {
  useLang();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(props.initialEmail);
  const [code, setCode] = useState('');
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    const mail = email.trim().toLowerCase();
    if (!mail.includes('@')) return Alert.alert(tr('Upišite e-mail kojim se prijavljujete.', 'Enter the e-mail you log in with.'));
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(mail);
    setBusy(false);
    if (error) return Alert.alert(tr('Kod nije poslan', 'Code not sent'), translate(errorText(error)));
    setEmail(mail);
    setStep('code');
  }

  async function savePassword() {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) return Alert.alert(tr('Upišite kod iz e-maila (samo brojke).', 'Enter the code from the e-mail (digits only).'));
    if (pass1.length < 6) return Alert.alert(tr('Nova lozinka mora imati barem 6 znakova.', 'The new password must be at least 6 characters long.'));
    if (pass1 !== pass2) return Alert.alert(tr('Lozinke se ne podudaraju.', 'The passwords do not match.'));
    setBusy(true);
    // 1) provjera koda -> korisnik je prijavljen; 2) postavljanje nove lozinke
    const v = await supabase.auth.verifyOtp({ email, token, type: 'recovery' });
    if (v.error) {
      setBusy(false);
      return Alert.alert(tr('Kod nije prihvaćen', 'Code not accepted'), translate(errorText(v.error)));
    }
    const u = await supabase.auth.updateUser({ password: pass1 });
    setBusy(false);
    if (u.error) {
      Alert.alert(tr('Prijavljeni ste, ali lozinka nije promijenjena', 'You are logged in, but the password was not changed'), translate(errorText(u.error)) + tr('\n\nPromijenite je u Profil → Privatnost i račun.', '\n\nChange it under Profile → Privacy and account.'));
    } else {
      Alert.alert(tr('Lozinka je promijenjena', 'Password changed'), tr('Prijavljeni ste s novom lozinkom.', 'You are logged in with your new password.'));
    }
  }

  return (
    <Screen>
      <View style={{ alignItems: 'flex-end', marginTop: 4 }}><LangToggle small /></View>
      <View style={{ marginTop: 16, marginBottom: 20 }}>
        <IconText icon="key-outline" color={C.text} size={22} bold>{tr('Nova lozinka', 'New password')}</IconText>
        <Text style={{ color: C.muted, marginTop: 6, lineHeight: 20 }}>
          {step === 'email'
            ? tr('Upišite e-mail kojim se prijavljujete. Poslat ćemo vam kod za postavljanje nove lozinke.', 'Enter the e-mail you log in with. We will send you a code to set a new password.')
            : tr(`Poslali smo kod na ${email}. Provjerite i mapu neželjene pošte (spam).`, `We have sent a code to ${email}. Please also check your spam folder.`)}
        </Text>
      </View>

      {step === 'email' ? (
        <>
          <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder={tr('vas@email.com', 'you@email.com')} />
          <Btn title={tr('Pošalji kod', 'Send code')} onPress={sendCode} loading={busy} style={{ marginTop: 8 }} />
        </>
      ) : (
        <>
          <Field label={tr('Kod iz e-maila', 'Code from the e-mail')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={10} placeholder="123456" />
          <Field label={tr('Nova lozinka', 'New password')} value={pass1} onChangeText={setPass1} secureTextEntry placeholder={tr('najmanje 6 znakova', 'at least 6 characters')} />
          <Field label={tr('Ponovite novu lozinku', 'Repeat the new password')} value={pass2} onChangeText={setPass2} secureTextEntry />
          <Btn title={tr('Spremi novu lozinku', 'Save new password')} onPress={savePassword} loading={busy} style={{ marginTop: 8 }} />
          <Btn title={tr('Pošalji novi kod', 'Send a new code')} variant="ghost" onPress={sendCode} disabled={busy} style={{ marginTop: 10 }} />
        </>
      )}

      <Btn title={tr('← Natrag na prijavu', '← Back to log in')} variant="ghost" onPress={props.onBack} style={{ marginTop: 24 }} />
    </Screen>
  );
}
