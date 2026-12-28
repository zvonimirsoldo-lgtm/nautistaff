// DIJELOVI SAMO ZA ŠIROKI EKRAN (web na računalu):
// profil gore desno, padajući izbornik za filtre, zaglavlje tablice sa sortiranjem.
// Na mobitelu (aplikacija i web na mobitelu) ništa se od ovoga ne prikazuje.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions, AppState } from 'react-native';
import { Text, TextInput } from './ui';
import { C } from './theme';
import { Icon, IconName } from './icons';
import { s } from './components';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { logout } from './push';
import { PrivacySection } from './privacy';
import { versionLabel } from './updates';
import { FeedbackModal } from './feedback';
import { COPYRIGHT } from './legal';
import { FramedImage, photoListeners } from './avatar';
import { getLang, tr } from './i18n';
import { SettingsModal } from './settings';
import { Alert } from './alert';
import { CONTACT_EMAIL } from './config';
import CompanyBadge from './companyBadge';

// web na računalu (široki prozor)
export function useWideWeb(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 820;
}

// ---------- PROFIL GORE DESNO ----------
// onStats: Statistika (samo vlasnici/admin) je u izborniku
// zlatni okvir s kormilom oko slike = verificiran poslodavac / verificirana posada
export function ProfileMenu(props: { onStats?: () => void }) {
  const { profile, session } = useAuth();
  const [open, setOpen] = useState(false);
  const [verified, setVerified] = useState(false);
  const [company, setCompany] = useState<string | null>(null);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const wideWeb = useWideWeb();
  const [privacy, setPrivacy] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!profile) return;
    const loadPhoto = async () => {
      const { data } = await supabase.from('profiles').select('avatar_path').eq('id', profile.id).maybeSingle();
      let p: string | null = (data as any)?.avatar_path ?? null;   // prije SQL nadogradnje 15: nema fotografije
      if (profile.role === 'employer') {
        const { data: co } = await supabase.from('companies').select('name, logo_path, verified').eq('owner_id', profile.id).maybeSingle();
        // poslodavac nema osobnu fotografiju -> u krugu je logo tvrtke
        if (!p) p = (co as any)?.logo_path ?? null;
        setVerified(!!(co as any)?.verified);
        setCompany((co as any)?.name ?? null);
      } else if (profile.role === 'worker') {
        const { data: w } = await supabase.from('worker_profiles').select('verified').eq('user_id', profile.id).maybeSingle();
        setVerified(!!(w as any)?.verified);
      }
      setPhoto(p);
    };
    loadPhoto();
    photoListeners.add(loadPhoto);
    // povratak u aplikaciju: ponovno provjeri sliku i verifikaciju (npr. admin je promijenio verifikaciju)
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') loadPhoto(); });
    return () => { photoListeners.delete(loadPhoto); sub.remove(); };
  }, [profile?.id]);
  // otvaranje izbornika: osvježi verifikaciju i sliku
  useEffect(() => { if (open) photoListeners.forEach((f) => f()); }, [open]);
  if (!profile) return null;
  const name = profile.full_name || session?.user?.email || '';
  const initials = (profile.full_name || session?.user?.email || '?')
    .split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  const roleLabel = profile.role === 'admin' ? 'Admin' : profile.role === 'employer' ? tr('Poslodavac', 'Employer') : tr('Posada', 'Crew');
  const roleColor = profile.role === 'employer' ? C.amberLight : profile.role === 'admin' ? C.green : C.sky;

  const Avatar = (p: { size: number }) => {
    const badge = Math.round(p.size * 0.5);
    return (
      <View style={{ width: p.size, height: p.size }}>
        <View style={{ width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: C.skyDark, borderWidth: verified ? 2.5 : 2, borderColor: verified ? C.amberLight : C.sky, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {photo
            ? <FramedImage path={photo} size={p.size} />
            : <Text style={{ color: C.bg, fontWeight: '700', fontSize: p.size * 0.38 }}>{initials}</Text>}
        </View>
        {verified ? (
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: badge, height: badge, borderRadius: badge / 2, backgroundColor: C.bg, borderWidth: 1.5, borderColor: C.amberLight, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={require('../assets/helm.png')} style={{ width: badge * 0.68, height: badge * 0.68 }} />
          </View>
        ) : null}
      </View>
    );
  };
  const Item = (p: { icon: IconName; text: string; onPress: () => void }) => (
    <Pressable onPress={p.onPress} style={({ hovered }: { hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.cardAlt, backgroundColor: hovered ? 'rgba(255,255,255,0.03)' : 'transparent' })}>
      <Icon name={p.icon} size={18} color={C.muted} style={{ marginRight: 10 }} />
      <Text style={{ color: C.text, fontSize: 14 }}>{p.text}</Text>
    </Pressable>
  );

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityLabel={tr('Profil', 'Profile')}>
        <Avatar size={34} />
        {Platform.OS === 'web' ? <Icon name="chevron-down" size={18} color={C.muted} style={{ marginLeft: 4 }} /> : null}
      </Pressable>

      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1 }}>
          <Pressable onPress={() => {}} style={{ position: 'absolute', top: 58, right: 14, width: 300, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}>
              <Avatar size={42} />
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{name}</Text>
                {profile.full_name ? <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{session?.user?.email}</Text> : null}
                <Text style={{ color: roleColor, fontSize: 12, fontWeight: '700', marginTop: 3 }}>
                  {verified ? (profile.role === 'employer' ? tr('Verificiran poslodavac', 'Verified employer') : tr('Verificirana posada', 'Verified crew')) : roleLabel}
                </Text>
              </View>
            </View>
            {/* tvrtka (mobitel): podaci iz Sudskog registra; na računalu je oznaka tvrtke u zaglavlju */}
            {profile.role === 'employer' && company && !wideWeb ? (
              <Pressable onPress={() => { setOpen(false); setCompanyOpen(true); }} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.cardAlt }}>
                {verified ? <Image source={require('../assets/helm.png')} style={{ width: 18, height: 18, marginRight: 10 }} /> : <Icon name="office-building-outline" size={18} color={C.muted} style={{ marginRight: 10 }} />}
                <Text style={{ color: C.text, fontSize: 14, flex: 1 }} numberOfLines={1}>{company}</Text>
                <Icon name="chevron-right" size={18} color={C.dim} />
              </Pressable>
            ) : null}
            {props.onStats ? <Item icon="chart-bar" text={tr('Statistika', 'Statistics')} onPress={() => { setOpen(false); props.onStats?.(); }} /> : null}
            {/* Postavke: jezik (posada i poslodavac; admin samo ako je već na engleskom – admin ekrani su na hrvatskom) i tema */}
            <Item icon="cog-outline" text={tr('Postavke', 'Settings')} onPress={() => { setOpen(false); setSettings(true); }} />
            <Item icon="shield-account-outline" text={tr('Privatnost i račun', 'Privacy and account')} onPress={() => { setOpen(false); setPrivacy(true); }} />
            {profile.role !== 'admin' ? <Item icon="email-outline" text={tr('Kontaktirajte nas', 'Contact us')} onPress={() => { setOpen(false); contactUs(); }} /> : null}
            {profile.role !== 'admin' ? <Item icon="message-alert-outline" text={tr('Pošalji dojam / prijavi grešku', 'Send feedback / report a problem')} onPress={() => { setOpen(false); setFeedback(true); }} /> : null}
            <Item icon="logout" text={tr('Odjava', 'Log out')} onPress={() => { setOpen(false); logout(); }} />
            <Text style={{ color: C.dim, fontSize: 11, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.cardAlt }}>
              {tr('Verzija aplikacije:', 'App version:')} {versionLabel()}{'\n'}{COPYRIGHT}
            </Text>
          </Pressable>
        </Pressable>
      </Modal>

      <FeedbackModal visible={feedback} onClose={() => setFeedback(false)} />
      <SettingsModal visible={settings} onClose={() => setSettings(false)} showLang={profile.role !== 'admin' || getLang() === 'en'} />
      {profile.role === 'employer' && !wideWeb ? <CompanyBadge ownerId={profile.id} controlled open={companyOpen} onClose={() => setCompanyOpen(false)} /> : null}
      <Modal visible={privacy} transparent animationType="fade" onRequestClose={() => setPrivacy(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <View style={{ width: '100%', maxWidth: 620, maxHeight: '90%', backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 16, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="shield-account-outline" size={20} color={C.sky} style={{ marginRight: 8 }} />
                <Text style={{ color: C.text, fontWeight: '700', fontSize: 16 }}>{tr('Privatnost i račun', 'Privacy and account')}</Text>
              </View>
              <Pressable onPress={() => setPrivacy(false)} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <PrivacySection userId={profile.id} role={profile.role} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

// ---------- PADAJUĆI IZBORNIK ZA FILTAR ----------
export function FilterSelect<T extends string>(props: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; width?: number;
}) {
  const ref = useRef<View>(null);
  const [pos, setPos] = useState<{ x: number; y: number; w: number } | null>(null);
  const cur = props.options.find((o) => o.value === props.value)?.label ?? '';
  const active = props.value !== props.options[0]?.value;
  function openMenu() {
    ref.current?.measureInWindow((x, y, w, h) => setPos({ x, y: y + h + 4, w }));
  }
  return (
    <View>
      <Text style={[s.label, { letterSpacing: 0.4 }]}>{props.label}</Text>
      <Pressable ref={ref} onPress={openMenu}
        style={{ flexDirection: 'row', alignItems: 'center', minWidth: props.width ?? 150, backgroundColor: C.card, borderWidth: 1, borderColor: active ? C.sky : C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Text style={{ color: active ? C.sky : C.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{cur}</Text>
        <Icon name="chevron-down" size={16} color={C.dim} style={{ marginLeft: 6 }} />
      </Pressable>
      <Modal visible={!!pos} transparent animationType="none" onRequestClose={() => setPos(null)}>
        <Pressable onPress={() => setPos(null)} style={{ flex: 1 }}>
          {pos ? (
            <View style={{ position: 'absolute', left: pos.x, top: pos.y, minWidth: Math.max(pos.w, 180), maxHeight: 340, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: 'hidden' }}>
              <ScrollView style={{ flexGrow: 0 }}>
                {props.options.map((o) => {
                  const on = o.value === props.value;
                  return (
                    <Pressable key={o.value} onPress={() => { props.onChange(o.value); setPos(null); }}
                      style={({ hovered }: { hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, backgroundColor: hovered ? 'rgba(56,189,248,0.08)' : 'transparent' })}>
                      <Icon name="check" size={15} color={on ? C.sky : 'transparent'} style={{ marginRight: 6 }} />
                      <Text style={{ color: on ? C.sky : C.text, fontSize: 13 }}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

// ---------- RASPON OD - DO (broj) ----------
export function RangeInput(props: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  const box = (v: string, set: (v: string) => void, ph: string) => (
    <TextInput value={v} onChangeText={(t) => set(t.replace(/[^0-9.,]/g, ''))} placeholder={ph} placeholderTextColor={C.dim}
      keyboardType="numeric"
      style={{ width: 54, color: C.text, fontSize: 13, paddingVertical: 8, outlineStyle: 'none' } as object} />
  );
  const active = !!(props.from || props.to);
  return (
    <View>
      <Text style={[s.label, { letterSpacing: 0.4 }]}>{props.label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: active ? C.sky : C.border, borderRadius: 10, paddingHorizontal: 10 }}>
        {box(props.from, props.onFrom, tr('od', 'from'))}
        <Text style={{ color: C.dim, marginHorizontal: 4 }}>–</Text>
        {box(props.to, props.onTo, tr('do', 'to'))}
      </View>
    </View>
  );
}

export const inRange = (v: number | null | undefined, from: string, to: string): boolean => {
  const f = Number(from.replace(',', '.')); const t = Number(to.replace(',', '.'));
  if (from && Number.isFinite(f) && (v == null || v < f)) return false;
  if (to && Number.isFinite(t) && (v == null || v > t)) return false;
  return true;
};

// ---------- PRETRAGA ----------
export function SearchBox(props: { value: string; onChange: (v: string) => void; placeholder: string; width?: number }) {
  return (
    <View style={[s.input, { flexDirection: 'row', alignItems: 'center', width: props.width ?? 280, paddingVertical: 0, alignSelf: 'flex-end' }]}>
      <Icon name="magnify" size={18} color={C.dim} style={{ marginRight: 6 }} />
      <TextInput value={props.value} onChangeText={props.onChange} placeholder={props.placeholder} placeholderTextColor={C.dim}
        autoCapitalize="none" autoCorrect={false}
        style={{ flex: 1, color: C.text, paddingVertical: 9, fontSize: 14, outlineStyle: 'none' } as object} />
      {props.value ? <Pressable onPress={() => props.onChange('')} hitSlop={8}><Icon name="close" size={16} color={C.dim} /></Pressable> : null}
    </View>
  );
}

// ---------- ZAGLAVLJE TABLICE SA SORTIRANJEM ----------
export type Sort<K extends string> = { key: K; asc: boolean };
export function TableHead<K extends string>(props: {
  cols: { key: K | null; label: string; flex: number }[]; sort?: Sort<K>; onSort?: (s: Sort<K>) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
      {props.cols.map((c) => {
        const on = !!c.key && props.sort?.key === c.key;
        const label = <Text style={{ color: on ? C.sky : C.dim, fontSize: 11, fontWeight: '600', letterSpacing: 0.4 }}>{c.label}{on ? (props.sort!.asc ? ' ▴' : ' ▾') : ''}</Text>;
        return c.key && props.onSort ? (
          <Pressable key={c.label} style={{ flex: c.flex, paddingRight: 6 }}
            onPress={() => props.onSort!({ key: c.key as K, asc: on ? !props.sort!.asc : true })}>{label}</Pressable>
        ) : <View key={c.label} style={{ flex: c.flex, paddingRight: 6 }}>{label}</View>;
      })}
    </View>
  );
}

export function sortBy<T>(list: T[], get: (x: T) => string | number | null | undefined, asc: boolean): T[] {
  return [...list].sort((a, b) => {
    const x = get(a); const y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'hr');
    return asc ? r : -r;
  });
}

// mala oznaka (tablice)
export function Pill(props: { text: string; color: string; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: props.color, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }}>
      {props.icon ? <Icon name={props.icon} size={12} color={props.color} style={{ marginRight: 4 }} /> : null}
      <Text style={{ color: props.color, fontSize: 11, fontWeight: '700' }}>{props.text}</Text>
    </View>
  );
}

// tablični red s isticanjem pri prelasku mišem
export function TableRow(props: { selected?: boolean; onPress?: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={props.onPress}
      style={({ hovered }: { hovered?: boolean }) => ({
        flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.cardAlt,
        backgroundColor: props.selected ? 'rgba(56,189,248,0.08)' : hovered ? 'rgba(255,255,255,0.025)' : 'transparent',
      })}>
      {props.children}
    </Pressable>
  );
}

// stat kartica (brojka)
export function StatTile(props: { icon: IconName; label: string; value: number | string; warn?: boolean }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 0, backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 12, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={props.icon} size={14} color={C.muted} style={{ marginRight: 6 }} />
        <Text style={{ color: C.muted, fontSize: 12 }}>{props.label}</Text>
      </View>
      <Text style={{ color: props.warn ? C.orange : C.text, fontSize: 24, fontWeight: '700', marginTop: 2 }}>{props.value}</Text>
    </View>
  );
}

// "Kontaktirajte nas": e-mail administratoru (adresa se vidi i ako mobitel nema aplikaciju za e-poštu)
function contactUs() {
  Alert.alert(tr('Kontaktirajte nas', 'Contact us'),
    tr(`Imate upit? Pišite nam na ${CONTACT_EMAIL} – odgovaramo u najkraćem roku.\n\nZa grešku u aplikaciji koristite „Pošalji dojam / prijavi grešku“.`,
       `Have a question? Write to us at ${CONTACT_EMAIL} – we will reply as soon as possible.\n\nTo report a problem in the app, use “Send feedback / report a problem”.`),
    [
      { text: tr('Zatvori', 'Close'), style: 'cancel' },
      { text: tr('Otvori e-mail', 'Open e-mail'), onPress: () => { Linking.openURL(`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('NautiStaff Live – upit')}`).catch(() => {}); } },
    ]);
}
