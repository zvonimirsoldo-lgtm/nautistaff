// "POŠALJI DOJAM / PRIJAVI GREŠKU": korisnik bira Greška / Prijedlog / Ostalo i napiše poruku.
// Aplikacija sama doda verziju i vrstu uređaja; poruka stiže administratoru (kartica Prijave).
import React, { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { KeyboardPad } from './keyboard';
import { Text } from './ui';
import { Alert } from './alert';
import { supabase } from './supabase';
import { Btn, Chips, Field, useToast } from './components';
import { C } from './theme';
import { Icon, IconName } from './icons';
import { errorText } from './utils';
import { versionLabel } from './updates';
import { useAuth } from './auth';
import { tr } from './i18n';

type Kind = 'bug' | 'idea' | 'other';

function platformText(): string {
  if (Platform.OS === 'web') {
    const ua = String((globalThis as any).navigator?.userAgent ?? '');
    const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'drugo';
    const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'preglednik';
    const w = (globalThis as any).innerWidth;
    return `web · ${os} · ${br}${w ? ` · ${w}px` : ''}`;
  }
  return `${Platform.OS} ${String(Platform.Version)}`;
}

export function FeedbackModal(props: { visible: boolean; onClose: () => void }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('bug');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!profile) return;
    if (msg.trim().length < 3) return Alert.alert(tr('Napišite par riječi', 'Write a few words'), tr('Opišite grešku ili prijedlog.', 'Describe the problem or suggestion.'));
    setBusy(true);
    const { error } = await supabase.from('feedback').insert({
      user_id: profile.id, kind, message: msg.trim().slice(0, 2000),
      app_version: versionLabel().slice(0, 80), platform: platformText().slice(0, 80),
    });
    setBusy(false);
    if (error) return Alert.alert(tr('Nije poslano', 'Not sent'), errorText(error));
    setMsg(''); setKind('bug');
    props.onClose();
    toast(tr('Hvala! Poruka je poslana.', 'Thank you! Your message has been sent.'));
  }

  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardPad style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <View style={{ width: '100%', maxWidth: 520, maxHeight: '92%', backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 16 }}>
            <ScrollView contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="message-alert-outline" size={20} color={C.sky} style={{ marginRight: 8 }} />
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{tr('Pošalji dojam ili prijavi grešku', 'Send feedback or report a problem')}</Text>
                </View>
                <Pressable onPress={props.onClose} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
              </View>
              <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>
                {tr('Svaka poruka nam pomaže da aplikacija bude bolja. Verziju aplikacije i vrstu uređaja dodajemo sami.', 'Every message helps us improve the app. We add the app version and device type automatically.')}
              </Text>
              <Chips label={tr('Vrsta', 'Type')} value={kind} onChange={setKind}
                options={[
                  { value: 'bug', label: tr('Greška', 'Problem'), icon: 'bug-outline' as IconName },
                  { value: 'idea', label: tr('Prijedlog', 'Suggestion'), icon: 'lightbulb-on-outline' as IconName },
                  { value: 'other', label: tr('Ostalo', 'Other'), icon: 'chat-outline' as IconName },
                ]} />
              <Field
                label={kind === 'bug' ? tr('Što se dogodilo? (gdje ste kliknuli, što ste očekivali)', 'What happened? (where you tapped, what you expected)') : kind === 'idea' ? tr('Vaš prijedlog', 'Your suggestion') : tr('Poruka', 'Message')}
                value={msg} onChangeText={setMsg} multiline maxLength={2000}
                placeholder={kind === 'bug' ? tr('npr. U Objavi, kad odaberem plovilo, nestane polje za plaću…', 'e.g. When I pick a boat, the pay field disappears…') : tr('npr. Bilo bi korisno kad bi…', 'e.g. It would be useful if…')}
                style={{ minHeight: 120, textAlignVertical: 'top' }}
              />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Btn title={tr('Odustani', 'Cancel')} variant="ghost" onPress={props.onClose} style={{ flex: 1 }} />
                <Btn title={tr('Pošalji', 'Send')} icon="send" loading={busy} onPress={send} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardPad>
    </Modal>
  );
}

// kartica s gumbom (profil posade, kartica Tvrtka)
export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.card }}>
      <Text style={{ color: C.text, fontWeight: '800' }}>{tr('Dojmovi i greške', 'Feedback and problems')}</Text>
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 2, marginBottom: 10 }}>
        {tr('Nešto ne radi kako treba ili imate ideju? Javite nam izravno iz aplikacije.', 'Something not working or have an idea? Tell us right from the app.')}
      </Text>
      <Btn title={tr('Pošalji dojam / prijavi grešku', 'Send feedback / report a problem')} icon="message-alert-outline" small variant="ghost" onPress={() => setOpen(true)} />
      <FeedbackModal visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}
