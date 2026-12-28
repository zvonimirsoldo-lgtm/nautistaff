// NOVČANIK DOKUMENATA (breveti, knjižice, tečajevi)
// Posada učita dokument -> administrator ga provjeri -> profil dobiva značku ✔ VERIFICIRAN.
// Aplikacija sama podsjeća 60 i 30 dana prije isteka (push, svaki dan u 9:00).
// Zdravstvene dokumente (sanitarna, liječnički) namjerno NE primamo.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Chips, Empty, Field, Screen, Title, useToast, VerifiedBadge, BtnRow } from '../../components';
import DatePickerModal from '../../datePicker';
import { openStored, pickFile, uploadFile } from '../../files';
import { C } from '../../theme';
import { errorText } from '../../utils';
import { IconText } from '../../icons';
import { tr } from '../../i18n';

const TYPES = ['STCW', 'Voditelj brodice', 'Pomorska knjižica', 'VHF / radio', 'Prva pomoć', 'Ostalo'];
// vrsta se u bazu sprema na hrvatskom; ovdje je samo prikaz na odabranom jeziku
const TYPE_EN: Record<string, string> = {
  'Voditelj brodice': 'Boat skipper licence', 'Pomorska knjižica': 'Seaman’s book', 'Prva pomoć': 'First aid', 'Ostalo': 'Other',
};
const typeLabel = (t: string) => tr(t, TYPE_EN[t] ?? t);

type Cert = {
  id: string; type: string; file_path: string; expires_on: string | null; doc_number: string | null;
  status: 'pending' | 'approved' | 'rejected';
};

// provjera dokumenta (administrator)
const REVIEW = {
  pending: { get text() { return tr('Na provjeri', 'Under review'); }, get color() { return C.amberLight; } },
  approved: { get text() { return tr('Provjereno', 'Checked'); }, get color() { return C.sky; } },
  rejected: { get text() { return tr('Odbijeno', 'Rejected'); }, get color() { return C.red; } },
};

const DAY = 86400000;
const startOfToday = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

// koliko još vrijedi: zeleno / narančasto (do 60 dana) / crveno (isteklo)
function validity(expires: string | null): { text: string; color: string; days: number | null } {
  if (!expires) return { text: tr('Bez roka', 'No expiry'), color: C.muted, days: null };
  const [y, m, d] = expires.split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d).getTime() - startOfToday().getTime()) / DAY);
  if (days < 0) return { text: tr('Isteklo', 'Expired'), color: C.red, days };
  if (days === 0) return { text: tr('Istječe danas', 'Expires today'), color: C.amber, days };
  if (days <= 60) return { text: tr(`Istječe za ${days} d`, `Expires in ${days} d`), color: C.amber, days };
  return { text: tr('Valjano', 'Valid'), color: C.green, days };
}

function showDate(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}.${y}.`;
}

function toIso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function LicencesScreen(props: { userId: string }) {
  const [certs, setCerts] = useState<Cert[]>([]);
  const [verified, setVerified] = useState(false);
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState(TYPES[0]);
  const [docNumber, setDocNumber] = useState('');
  const [expires, setExpires] = useState<Date | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const [{ data: c }, { data: wp }] = await Promise.all([
      supabase.from('certificates').select('id, type, file_path, expires_on, doc_number, status').eq('user_id', props.userId),
      supabase.from('worker_profiles').select('verified').eq('user_id', props.userId).maybeSingle(),
    ]);
    // najhitniji prvi: istekli, pa oni koji uskoro istječu, pa ostali
    const list = ((c ?? []) as Cert[]).sort((a, b) => {
      const da = validity(a.expires_on).days ?? 99999;
      const db = validity(b.expires_on).days ?? 99999;
      return da - db;
    });
    setCerts(list);
    setVerified(!!wp?.verified);
  }, [props.userId]);

  useEffect(() => { load(); }, [load]);

  function resetForm() {
    setType(TYPES[0]); setDocNumber(''); setExpires(null); setAdding(false);
  }

  async function upload() {
    try {
      const file = await pickFile(['application/pdf', 'image/*']);
      if (!file) return;
      setBusy(true);
      const path = `${props.userId}/${Date.now()}.${file.ext}`;
      await uploadFile('certificates', path, file);
      const { error } = await supabase.from('certificates').insert({
        user_id: props.userId, type, file_path: path,
        expires_on: expires ? toIso(expires) : null,
        doc_number: docNumber.trim() || null,
      });
      if (error) throw error;
      toast(tr('Dokument poslan na provjeru', 'Document sent for review'));
      resetForm();
      load();
    } catch (e) {
      Alert.alert(tr('Dokument nije učitan', 'Document not uploaded'), errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(cert: Cert) {
    Alert.alert(tr('Obrisati dokument?', 'Delete document?'), `${typeLabel(cert.type)} – ${tr('datoteka se trajno briše.', 'the file is deleted permanently.')}`, [
      { text: tr('Odustani', 'Cancel'), style: 'cancel' },
      {
        text: tr('Obriši', 'Delete'), style: 'destructive', onPress: async () => {
          await supabase.storage.from('certificates').remove([cert.file_path]);
          const { error } = await supabase.from('certificates').delete().eq('id', cert.id);
          if (error) Alert.alert(tr('Greška', 'Error'), errorText(error));
          load();
        },
      },
    ]);
  }

  const expiring = certs.filter((c) => { const v = validity(c.expires_on); return v.days != null && v.days <= 60; });
  const approved = certs.filter((c) => c.status === 'approved').length;

  return (
    <Screen>
      <Title icon="certificate-outline">{tr('Breveti i dokumenti', 'Licences and documents')}</Title>

      {/* sažetak: značka + što traži pažnju */}
      <Card style={{ borderColor: verified ? 'rgba(245,158,11,0.6)' : C.border }}>
        {verified ? <VerifiedBadge /> : (
          <Text style={{ color: C.text, fontWeight: '800' }}>{tr('Profil još nema oznaku „Verificiran"', 'Your profile is not “Verified” yet')}</Text>
        )}
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>
          {certs.length === 0
            ? tr('Učitajte svoje brevete i knjižice. Nakon provjere administratora profil dobiva značku koju poslodavci vide uz vašu prijavu.',
              'Upload your licences and seaman’s book. Once the administrator checks them, your profile gets a badge that employers see with your application.')
            : tr(`${certs.length} ${certs.length === 1 ? 'dokument' : 'dokumenata'} · ${approved} provjereno`, `${certs.length} ${certs.length === 1 ? 'document' : 'documents'} · ${approved} checked`)}
        </Text>
        {expiring.length > 0 ? (
          <IconText icon="alert-outline" iconColor={C.amber} color={C.amber} size={12} bold style={{ marginTop: 6 }}>
            {tr(`${expiring.length === 1 ? '1 dokument traži' : `${expiring.length} dokumenta traže`} pažnju – istječe ili je istekao`,
              `${expiring.length === 1 ? '1 document needs' : `${expiring.length} documents need`} attention – expiring or expired`)}
          </IconText>
        ) : null}
        <IconText icon="bell-outline" iconColor={C.dim} color={C.dim} size={11} style={{ marginTop: 6 }}>
          {tr('Podsjetit ćemo vas 60 i 30 dana prije isteka.', 'We will remind you 60 and 30 days before expiry.')}
        </IconText>
      </Card>

      {/* novi dokument */}
      {!adding ? (
        <Btn title={tr('Dodaj dokument', 'Add document')} icon="plus" onPress={() => setAdding(true)} style={{ marginBottom: 6 }} />
      ) : (
        <Card style={{ borderColor: C.sky }}>
          <Text style={{ color: C.text, fontWeight: '900', marginBottom: 8 }}>{tr('Novi dokument', 'New document')}</Text>
          <Chips label={tr('Vrsta', 'Type')} options={TYPES.map((t) => ({ value: t, label: typeLabel(t) }))} value={type} onChange={setType} />
          <Field label={tr('Broj dokumenta (neobavezno)', 'Document number (optional)')} value={docNumber} onChangeText={setDocNumber} placeholder={tr('npr. 10294/B', 'e.g. 10294/B')} maxLength={60} />
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{tr('Vrijedi do (neobavezno)', 'Valid until (optional)')}</Text>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginBottom: 10, backgroundColor: C.bg }}
          >
            <IconText icon="calendar-month-outline" color={expires ? C.text : C.dim} size={14}>
              {expires ? showDate(toIso(expires)) : tr('Odaberite datum isteka', 'Choose the expiry date')}
            </IconText>
          </Pressable>
          {expires ? (
            <Pressable onPress={() => setExpires(null)} style={{ marginTop: -6, marginBottom: 10 }}>
              <IconText icon="close" iconColor={C.dim} color={C.dim} size={11}>{tr('Ukloni datum (dokument bez roka)', 'Remove date (no expiry)')}</IconText>
            </Pressable>
          ) : null}
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 10 }}>
            {tr('Zdravstvene dokumente (sanitarna iskaznica, liječnički pregled) aplikacija ne pohranjuje.', 'The app does not store health documents (health card, medical certificate).')}
          </Text>
          <BtnRow>
            <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={resetForm} disabled={busy} />
            <Btn title={tr('Odaberi datoteku i pošalji', 'Choose file and send')} icon="paperclip" small onPress={upload} loading={busy} />
          </BtnRow>
          <DatePickerModal
            visible={pickerOpen}
            value={expires}
            min={startOfToday()}
            max={new Date(new Date().getFullYear() + 15, 11, 31)}
            title={tr('Dokument vrijedi do', 'Document valid until')}
            onPick={setExpires}
            onClose={() => setPickerOpen(false)}
          />
        </Card>
      )}

      <Title icon="folder-outline">{tr('Moji dokumenti', 'My documents')}</Title>
      {certs.length === 0 ? <Empty text={tr('Još niste učitali nijedan dokument.', 'You have not uploaded any documents yet.')} /> : certs.map((c) => {
        const v = validity(c.expires_on);
        const r = REVIEW[c.status];
        return (
          <Card key={c.id} style={{ borderLeftWidth: 4, borderLeftColor: v.color, opacity: c.status === 'rejected' ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <Text style={{ color: C.text, fontWeight: '900', fontSize: 16, flex: 1 }}>{typeLabel(c.type)}</Text>
              <Badge text={r.text} icon={c.status === 'approved' ? 'check-decagram-outline' : c.status === 'pending' ? 'timer-sand' : 'close-circle-outline'} color={r.color} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <Badge text={v.text} icon={v.days == null ? 'infinity' : v.days < 0 ? 'calendar-remove-outline' : v.days <= 60 ? 'calendar-alert' : 'calendar-check-outline'} color={v.color} />
              {c.expires_on ? <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Vrijedi do', 'Valid until')} {showDate(c.expires_on)}</Text> : null}
            </View>
            {c.doc_number ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>{tr('Br. dokumenta:', 'Doc. no.:')} {c.doc_number}</Text> : null}
            {c.status === 'rejected' ? (
              <Text style={{ color: C.red, fontSize: 11, marginTop: 4 }}>{tr('Administrator nije prihvatio dokument. Učitajte jasniju ili važeću verziju.', 'The administrator did not accept the document. Upload a clearer or valid version.')}</Text>
            ) : null}
            {v.days != null && v.days < 0 ? (
              <Text style={{ color: C.red, fontSize: 11, marginTop: 4 }}>{tr('Istekao dokument ne računa se za značku VERIFICIRAN. Učitajte obnovljeni.', 'An expired document does not count towards the VERIFIED badge. Upload the renewed one.')}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <Btn title={tr('Pogledaj', 'View')} icon="eye-outline" small variant="ghost" onPress={() => openStored('certificates', c.file_path).catch((e) => Alert.alert(tr('Greška', 'Error'), errorText(e)))} />
              <Btn title={tr('Obriši', 'Delete')} icon="trash-can-outline" small variant="danger" onPress={() => remove(c)} />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
