// POSTAVKE (v2.46): jezik i tema (tamna / svijetla / prema mobitelu)
// Otvara se iz izbornika profila (gore desno).
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './ui';
import { C, getThemePref, onThemePref, setThemePref, ThemePref } from './theme';
import { Icon, IconName } from './icons';
import { getLang, Lang, setLang, tr, useLang } from './i18n';

function Option(props: { on: boolean; icon?: IconName; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={props.onPress} accessibilityRole="radio" accessibilityState={{ selected: props.on }}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 12, marginBottom: 8,
        backgroundColor: C.card, borderWidth: props.on ? 2 : 1, borderColor: props.on ? C.sky : C.border, opacity: pressed ? 0.8 : 1,
      })}>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: props.on ? C.sky : C.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        {props.on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.sky }} /> : null}
      </View>
      {props.icon ? <Icon name={props.icon} size={20} color={props.on ? C.sky : C.muted} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: props.on ? '800' : '400' }}>{props.title}</Text>
        {props.sub ? <Text style={{ color: C.dim, fontSize: 12, marginTop: 1 }}>{props.sub}</Text> : null}
      </View>
    </Pressable>
  );
}

const Heading = (p: { children: string }) => (
  <Text style={{ color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8, marginTop: 6 }}>{p.children}</Text>
);

export function SettingsModal(props: { visible: boolean; onClose: () => void; showLang: boolean }) {
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const [pref, setPref] = useState<ThemePref>(getThemePref());
  useEffect(() => onThemePref(setPref), []);

  const pickLang = (l: Lang) => { if (l !== getLang()) { props.onClose(); setLang(l); } };
  const pickTheme = (p: ThemePref) => { if (p !== pref) { props.onClose(); setTimeout(() => setThemePref(p), 50); } };

  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <Pressable onPress={props.onClose} style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.55)', justifyContent: 'center', padding: 16 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: C.bg, borderRadius: 18, borderWidth: 1, borderColor: C.border, maxWidth: 460, width: '100%', alignSelf: 'center', maxHeight: '90%', overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Icon name="cog-outline" size={20} color={C.sky} style={{ marginRight: 8 }} />
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, flex: 1 }}>{tr('Postavke', 'Settings')}</Text>
            <Pressable onPress={props.onClose} hitSlop={10} accessibilityLabel={tr('Zatvori', 'Close')}><Icon name="close" size={22} color={C.muted} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}>
            {props.showLang ? (
              <>
                <Heading>{tr('JEZIK', 'LANGUAGE')}</Heading>
                <Option on={lang === 'hr'} title="Hrvatski" onPress={() => pickLang('hr')} />
                <Option on={lang === 'en'} title="English" onPress={() => pickLang('en')} />
              </>
            ) : null}
            <Heading>{tr('TEMA', 'THEME')}</Heading>
            <Option on={pref === 'system'} icon="cellphone" title={tr('Prema mobitelu', 'Match device')}
              sub={tr('Svijetla ili tamna, kao na mobitelu (noćni način)', 'Light or dark, following your device (dark mode)')} onPress={() => pickTheme('system')} />
            <Option on={pref === 'light'} icon="white-balance-sunny" title={tr('Svijetla', 'Light')} onPress={() => pickTheme('light')} />
            <Option on={pref === 'dark'} icon="weather-night" title={tr('Tamna', 'Dark')} onPress={() => pickTheme('dark')} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
