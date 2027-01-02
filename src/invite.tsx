// GUMB "POZOVI KOLEGU": dijeljenje aplikacije s drugim testerima.
// Mobitel: sustavni izbornik dijeljenja (WhatsApp, Viber, SMS, e-mail…)
// Računalo: poruka se kopira (ili dijeli, ako preglednik to podržava).
import React from 'react';
import { Platform, Share, View } from 'react-native';
import { Text } from './ui';
import { Alert } from './alert';
import { Btn, useToast } from './components';
import { C } from './theme';
import { tr } from './i18n';
import { INVITE_ANDROID_URL, INVITE_WEB_URL, INVITE_IOS_URL } from './config';

function inviteText(role: 'worker' | 'employer'): string {
  const what = role === 'employer'
    ? tr('brzo pronalaženje skipera, hostesa i osoblja baze', 'quickly finding skippers, hostesses and base staff')
    : tr('brzo pronalaženje posla na brodu i u charter bazi', 'quickly finding work on board and at charter bases');
  return tr(`Probaj NautiStaff Live – aplikaciju za ${what}.`, `Try NautiStaff Live – the app for ${what}.`) + `\n\niPhone: ${INVITE_IOS_URL}\nAndroid: ${INVITE_ANDROID_URL}\nWeb: ${INVITE_WEB_URL}`;
}

export default function InviteButton(props: { role: 'worker' | 'employer' }) {
  const toast = useToast();
  async function share() {
    const message = inviteText(props.role);
    if (Platform.OS !== 'web') {
      try { await Share.share({ message }); } catch { /* korisnik je odustao */ }
      return;
    }
    const nav = (globalThis as any).navigator;
    try {
      if (nav?.share) { await nav.share({ text: message }); return; }   // web na mobitelu
    } catch { return; }                                                  // odustao od dijeljenja
    try {
      await nav.clipboard.writeText(message);
      toast(tr('Poruka s linkovima je kopirana – zalijepite je u WhatsApp, e-mail…', 'The message with links has been copied – paste it into WhatsApp, e-mail…'));
    } catch {
      Alert.alert(tr('Pozovi prijatelja', 'Invite a friend'), message);
    }
  }
  return (
    <View style={{ marginTop: 18, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(56,189,248,0.35)', backgroundColor: 'rgba(56,189,248,0.06)' }}>
      <Text style={{ color: C.text, fontWeight: '800' }}>{tr('Pozovi prijatelja', 'Invite a friend')}</Text>
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 2, marginBottom: 10 }}>
        {props.role === 'employer'
          ? tr('Pošaljite NautiStaff Live drugim charter firmama ili svojoj posadi.', 'Share NautiStaff Live with other charter companies or your crew.')
          : tr('Pošaljite NautiStaff Live kolegama skiperima, hostesama i ostaloj posadi.', 'Share NautiStaff Live with fellow skippers, hostesses and other crew.')}
      </Text>
      <Btn title={Platform.OS === 'web' ? tr('Pošalji / kopiraj poziv', 'Send / copy invite') : tr('Pošalji poziv', 'Send invite')} icon="share-variant" small onPress={share} />
    </View>
  );
}
