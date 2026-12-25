import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { KeyboardPad } from './keyboard';
import { Text } from './ui';
import { Alert } from './alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlockedList } from './blocks';
import { supabase } from './supabase';
import { Btn, Field, Toggle, useToast, BtnRow } from './components';
import { useAuth } from './auth';
import { logout } from './push';
import { C } from './theme';
import { errorText } from './utils';
import { LegalSection, PRIVACY, TERMS, TERMS_VERSION } from './legal';
import { Icon, IconText } from './icons';
import { getLang, tr } from './i18n';

// ---------- Prikaz Uvjeta ili Politike privatnosti preko cijelog ekrana ----------
export function LegalModal(props: { doc: 'terms' | 'privacy' | null; onClose: () => void }) {
  const sections: LegalSection[] = props.doc === 'privacy' ? PRIVACY : TERMS;
  const title = props.doc === 'privacy' ? tr('Politika privatnosti', 'Privacy policy') : tr('Uvjeti korištenja', 'Terms of use');
  return (
    <Modal visible={!!props.doc} animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <Text style={{ color: C.text, fontWeight: '900', fontSize: 17, flex: 1 }}>{title}</Text>
          <Btn title={tr('Zatvori', 'Close')} small variant="ghost" onPress={props.onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 12 }}>{tr('Verzija', 'Version')} {TERMS_VERSION}</Text>
          {getLang() === 'en' ? (
            <Text style={{ color: C.amberLight, fontSize: 12, marginBottom: 12 }}>The legal texts are currently available in Croatian only. An English version is in preparation.</Text>
          ) : null}
          {sections.map((sec) => (
            <View key={sec.title} style={{ marginBottom: 16 }}>
              <Text style={{ color: C.sky, fontWeight: '900', fontSize: 14, marginBottom: 6 }}>{sec.title}</Text>
              {sec.body.map((p, i) => (
                <Text key={i} style={{ color: C.text, fontSize: 13, lineHeight: 19, marginBottom: 6 }}>{p}</Text>
              ))}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// ---------- Kvačica ----------
function Check(props: { checked: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={props.onToggle} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 }}>
      <View style={{
        width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: props.checked ? C.sky : C.muted,
        backgroundColor: props.checked ? C.skyDark : 'transparent', alignItems: 'center', justifyContent: 'center', marginRight: 10, marginTop: 1,
      }}>
        {props.checked ? <Icon name="check" size={15} color={C.bg} /> : null}
      </View>
      <View style={{ flex: 1 }}>{props.children}</View>
    </Pressable>
  );
}

// ---------- Ekran prihvaćanja uvjeta (nakon registracije ili kad se uvjeti promijene) ----------
export function TermsGate() {
  const { profile, reloadProfile } = useAuth();
  const [doc, setDoc] = useState<'terms' | 'privacy' | null>(null);
  const [c1, setC1] = useState(false);
  const [c2, setC2] = useState(false);
  const [c3, setC3] = useState(false);
  const [busy, setBusy] = useState(false);
  const isUpdate = !!profile?.terms_version;

  async function accept() {
    setBusy(true);
    const { error } = await supabase.rpc('accept_terms', { p_version: TERMS_VERSION });
    if (error) {
      setBusy(false);
      return Alert.alert(tr('Greška', 'Error'), errorText(error));
    }
    await reloadProfile();
    setBusy(false);
  }

  const link = (label: string, d: 'terms' | 'privacy') => (
    <Text style={{ color: C.sky, fontWeight: '800', textDecorationLine: 'underline' }} onPress={() => setDoc(d)}>{label}</Text>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 20, paddingTop: 30 }}>
      <Text style={{ color: C.text, fontWeight: '900', fontSize: 20, marginBottom: 8 }}>
        {isUpdate ? tr('Uvjeti su ažurirani', 'The terms have been updated') : tr('Još jedan korak', 'One more step')}
      </Text>
      <Text style={{ color: C.muted, marginBottom: 20, lineHeight: 20 }}>
        {isUpdate
          ? tr('Promijenili smo Uvjete korištenja ili Politiku privatnosti. Za nastavak ih pročitajte i prihvatite.', 'We have changed the Terms of use or the Privacy policy. To continue, please read and accept them.')
          : tr('NautiStaff Live je oglasnik koji povezuje posadu i poslodavce. Prije korištenja pročitajte kako radimo i kako štitimo vaše podatke.', 'NautiStaff Live is a job board that connects crew and employers. Before using it, please read how we work and how we protect your data.')}
      </Text>

      <Check checked={c1} onToggle={() => setC1(!c1)}>
        <Text style={{ color: C.text, lineHeight: 20 }}>{tr('Pročitao/la sam i prihvaćam', 'I have read and accept the')} {link(tr('Uvjete korištenja', 'Terms of use'), 'terms')}.</Text>
      </Check>
      <Check checked={c2} onToggle={() => setC2(!c2)}>
        <Text style={{ color: C.text, lineHeight: 20 }}>{tr('Upoznat/a sam s', 'I have read the')} {link(tr('Politikom privatnosti', 'Privacy policy'), 'privacy')}.</Text>
      </Check>
      <Check checked={c3} onToggle={() => setC3(!c3)}>
        <Text style={{ color: C.text, lineHeight: 20 }}>{tr('Imam najmanje 18 godina.', 'I am at least 18 years old.')}</Text>
      </Check>

      <Btn title={tr('Prihvaćam i nastavljam', 'Accept and continue')} onPress={accept} loading={busy} disabled={!(c1 && c2 && c3)} style={{ marginTop: 8 }} />
      <Btn title={tr('Odjava', 'Log out')} variant="ghost" onPress={logout} style={{ marginTop: 12 }} />
      <LegalModal doc={doc} onClose={() => setDoc(null)} />
    </ScrollView>
  );
}

// ---------- Brisanje svih vlastitih datoteka iz spremnika ----------
async function removeMyFiles(userId: string) {
  for (const bucket of ['cv', 'certificates', 'avatars'] as const) {
    const { data } = await supabase.storage.from(bucket).list(userId, { limit: 1000 });
    const paths = (data ?? []).map((f: { name: string }) => `${userId}/${f.name}`);
    if (paths.length) await supabase.storage.from(bucket).remove(paths);
  }
}

// ---------- Promjena lozinke za prijavljenog korisnika ----------
function ChangePasswordModal(props: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (p1.length < 6) return Alert.alert(tr('Nova lozinka mora imati barem 6 znakova.', 'The new password must be at least 6 characters long.'));
    if (p1 !== p2) return Alert.alert(tr('Lozinke se ne podudaraju.', 'The passwords do not match.'));
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return Alert.alert(tr('Lozinka nije promijenjena', 'Password not changed'), errorText(error));
    setP1(''); setP2('');
    props.onClose();
    toast(tr('Lozinka je promijenjena', 'Password changed'));
  }

  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardPad style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 }}>
        <View style={{ backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16 }}>
          <IconText icon="key-outline" color={C.text} size={16} bold style={{ marginBottom: 12 }}>{tr('Promijeni lozinku', 'Change password')}</IconText>
          <Field label={tr('Nova lozinka', 'New password')} value={p1} onChangeText={setP1} secureTextEntry placeholder={tr('najmanje 6 znakova', 'at least 6 characters')} />
          <Field label={tr('Ponovite novu lozinku', 'Repeat the new password')} value={p2} onChangeText={setP2} secureTextEntry />
          <BtnRow>
            <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={props.onClose} />
            <Btn title={tr('Spremi', 'Save')} small onPress={save} loading={busy} />
          </BtnRow>
        </View>
      </KeyboardPad>
    </Modal>
  );
}

// ---------- Okvir "Privatnost i račun" (u profilu posade, tvrtke i admina) ----------
// promjena dozvole za lokaciju javlja se i ekranu s ponudama (izbornik gore desno nema izravnu vezu s njim)
export const locationListeners = new Set<() => void>();

export function PrivacySection(props: { userId: string; role: 'worker' | 'employer' | 'admin'; onLocationChanged?: () => void }) {
  const toast = useToast();
  const [doc, setDoc] = useState<'terms' | 'privacy' | null>(null);
  const [shareLoc, setShareLoc] = useState(true);
  const [healthAt, setHealthAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: p } = await supabase.from('profiles').select('health_consent_at').eq('id', props.userId).maybeSingle();
      setHealthAt(p?.health_consent_at ?? null);
      if (props.role === 'worker') {
        const { data: w } = await supabase.from('worker_profiles').select('share_location').eq('user_id', props.userId).maybeSingle();
        setShareLoc(w?.share_location ?? true);
      }
    })();
  }, [props.userId, props.role]);

  async function toggleLocation(v: boolean) {
    setShareLoc(v);
    const patch = v ? { share_location: true } : { share_location: false, lat: null, lng: null };
    const { error } = await supabase.from('worker_profiles').update(patch).eq('user_id', props.userId);
    if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
    toast(v ? tr('Lokacija uključena', 'Location on') : tr('Lokacija isključena i spremljena lokacija obrisana', 'Location off and the saved location deleted'));
    props.onLocationChanged?.();
    locationListeners.forEach((f) => f());
  }

  function withdrawHealth() {
    Alert.alert(tr('Povući privolu?', 'Withdraw consent?'), tr('Sanitarna iskaznica bit će obrisana, a oznaka verifikacije će se ponovno izračunati.', 'The health card will be deleted and the verification badge recalculated.'), [
      { text: tr('Odustani', 'Cancel'), style: 'cancel' },
      {
        text: tr('Povuci privolu', 'Withdraw consent'), style: 'destructive', onPress: async () => {
          const { data } = await supabase.from('certificates').select('id, file_path').eq('user_id', props.userId).ilike('type', '%sanitarn%');
          const rows = (data ?? []) as { id: string; file_path: string }[];
          if (rows.length) {
            await supabase.storage.from('certificates').remove(rows.map((r) => r.file_path));
            await supabase.from('certificates').delete().in('id', rows.map((r) => r.id));
          }
          const { error } = await supabase.rpc('set_health_consent', { p_consent: false });
          if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
          setHealthAt(null);
          toast(tr('Privola povučena, dokument obrisan', 'Consent withdrawn, document deleted'));
        },
      },
    ]);
  }

  async function exportData() {
    setBusy('export');
    const { data, error } = await supabase.rpc('export_my_data');
    setBusy(null);
    if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
    const text = JSON.stringify(data, null, 2);
    if (Platform.OS === 'web') {
      // na PC-u podaci se preuzimaju kao datoteka
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'moji-podaci-nautistaff.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    await Share.share({ title: tr('Moji podaci - NautiStaff Live', 'My data - NautiStaff Live'), message: text });
  }

  function deleteAccount() {
    Alert.alert(
      tr('Obrisati račun?', 'Delete account?'),
      props.role === 'employer'
        ? tr('Trajno se brišu vaš račun, tvrtka, svi oglasi i prijave na njih.', 'Your account, company, all jobs and their applications are deleted permanently.')
        : tr('Trajno se brišu vaš račun, profil, CV, licence, prijave i kalendar.', 'Your account, profile, CV, licences, applications and calendar are deleted permanently.'),
      [
        { text: tr('Odustani', 'Cancel'), style: 'cancel' },
        {
          text: tr('Nastavi', 'Continue'), style: 'destructive', onPress: () => Alert.alert(
            tr('Jeste li sigurni?', 'Are you sure?'), tr('Ovo se ne može poništiti.', 'This cannot be undone.'),
            [
              { text: tr('Ne', 'No'), style: 'cancel' },
              {
                text: tr('Da, obriši sve', 'Yes, delete everything'), style: 'destructive', onPress: async () => {
                  setBusy('delete');
                  try {
                    await removeMyFiles(props.userId);
                    const { error } = await supabase.rpc('delete_my_account');
                    if (error) throw error;
                    await logout();
                  } catch (e) {
                    Alert.alert(tr('Račun nije obrisan', 'Account not deleted'), errorText(e));
                  } finally {
                    setBusy(null);
                  }
                },
              },
            ],
          ),
        },
      ],
    );
  }

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <Btn title={tr('Uvjeti korištenja', 'Terms of use')} icon="file-document-outline" small variant="ghost" onPress={() => setDoc('terms')} />
        <Btn title={tr('Politika privatnosti', 'Privacy policy')} icon="shield-lock-outline" small variant="ghost" onPress={() => setDoc('privacy')} />
      </View>

      {props.role === 'worker' ? (
        <>
          <Toggle label={tr('Koristi moju lokaciju za ponude u blizini', 'Use my location for nearby offers')} value={shareLoc} onChange={toggleLocation} />
          <Text style={{ color: C.dim, fontSize: 11, marginTop: -4, marginBottom: 12 }}>
            {tr('Pamtimo samo približnu zadnju lokaciju. Kad isključite, odmah je brišemo.', 'We only keep your approximate last location. When you turn it off, we delete it immediately.')}
          </Text>
          {/* zdravstvene dokumente više ne primamo; stara privola (ako postoji) može se povući */}
          {healthAt ? (
            <>
              <Text style={{ color: C.muted, fontSize: 12, marginBottom: 4 }}>
                {tr('Ranije dana privola za zdravstvene podatke:', 'Earlier consent for health data:')} {new Date(healthAt).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'hr-HR')}
              </Text>
              <Btn title={tr('Povuci privolu', 'Withdraw consent')} small variant="ghost" onPress={withdrawHealth} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
            </>
          ) : null}
        </>
      ) : null}

      {props.role !== 'admin' ? <BlockedList /> : null}

      <Btn title={tr('Promijeni lozinku', 'Change password')} icon="key-outline" variant="ghost" onPress={() => setPwOpen(true)} style={{ marginBottom: 8 }} />
      <Btn title={tr('Preuzmi moje podatke', 'Download my data')} icon="download-outline" variant="ghost" onPress={exportData} loading={busy === 'export'} style={{ marginBottom: 8 }} />
      <Btn title={tr('Obriši račun', 'Delete account')} icon="trash-can-outline" variant="danger" onPress={deleteAccount} loading={busy === 'delete'} />

      <ChangePasswordModal visible={pwOpen} onClose={() => setPwOpen(false)} />
      <LegalModal doc={doc} onClose={() => setDoc(null)} />
    </View>
  );
}
