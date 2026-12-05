// NOVČANIK DOKUMENATA (breveti, knjižice, tečajevi)
// Posada učita dokument -> administrator ga provjeri -> profil dobiva značku ✔ VERIFICIRAN.
// Aplikacija sama podsjeća 60 i 30 dana prije isteka (push, svaki dan u 9:00).
// Zdravstvene dokumente (sanitarna, liječnički) namjerno NE primamo.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Chips, Empty, Field, Screen, Title, useToast, VerifiedBadge } from '../../components';
import DatePickerModal from '../../datePicker';
import { openStored, pickFile, uploadFile } from '../../files';
import { C } from '../../theme';
import { errorText } from '../../utils';
import { IconText } from '../../icons';

const TYPES = ['STCW', 'Voditelj brodice', 'Pomorska knjižica', 'VHF / radio', 'Prva pomoć', 'Ostalo'];

type Cert = {
  id: string; type: string; file_path: string; expires_on: string | null; doc_number: string | null;
  status: 'pending' | 'approved' | 'rejected';
};

// provjera dokumenta (administrator)
const REVIEW = {
  pending: { text: 'Na provjeri', color: C.amberLight },
  approved: { text: 'Provjereno', color: C.sky },
  rejected: { text: 'Odbijeno', color: C.red },
};

const DAY = 86400000;
const startOfToday = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

// koliko još vrijedi: zeleno / narančasto (do 60 dana) / crveno (isteklo)
function validity(expires: string | null): { text: string; color: string; days: number | null } {
  if (!expires) return { text: 'Bez roka', color: C.muted, days: null };
  const [y, m, d] = expires.split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d).getTime() - startOfToday().getTime()) / DAY);
  if (days < 0) return { text: 'Isteklo', color: C.red, days };
  if (days === 0) return { text: 'Istječe danas', color: C.amber, days };
  if (days <= 60) return { text: `Istječe za ${days} d`, color: C.amber, days };
  return { text: 'Valjano', color: C.green, days };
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
      toast('Dokument poslan na provjeru');
      resetForm();
      load();
    } catch (e) {
      Alert.alert('Dokument nije učitan', errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(cert: Cert) {
    Alert.alert('Obrisati dokument?', `${cert.type} – datoteka se trajno briše.`, [
      { text: 'Odustani', style: 'cancel' },
      {
        text: 'Obriši', style: 'destructive', onPress: async () => {
          await supabase.storage.from('certificates').remove([cert.file_path]);
          const { error } = await supabase.from('certificates').delete().eq('id', cert.id);
          if (error) Alert.alert('Greška', errorText(error));
          load();
        },
      },
    ]);
  }

  const expiring = certs.filter((c) => { const v = validity(c.expires_on); return v.days != null && v.days <= 60; });
  const approved = certs.filter((c) => c.status === 'approved').length;

  return (
    <Screen>
      <Title icon="certificate-outline">Breveti i dokumenti</Title>

      {/* sažetak: značka + što traži pažnju */}
      <Card style={{ borderColor: verified ? 'rgba(245,158,11,0.6)' : C.border }}>
        {verified ? <VerifiedBadge /> : (
          <Text style={{ color: C.text, fontWeight: '800' }}>Profil još nema oznaku „Verificiran"</Text>
        )}
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>
          {certs.length === 0
            ? 'Učitajte svoje brevete i knjižice. Nakon provjere administratora profil dobiva značku koju poslodavci vide uz vašu prijavu.'
            : `${certs.length} ${certs.length === 1 ? 'dokument' : 'dokumenata'} · ${approved} provjereno`}
        </Text>
        {expiring.length > 0 ? (
          <IconText icon="alert-outline" iconColor={C.amber} color={C.amber} size={12} bold style={{ marginTop: 6 }}>
            {expiring.length === 1 ? '1 dokument traži' : `${expiring.length} dokumenta traže`} pažnju – istječe ili je istekao
          </IconText>
        ) : null}
        <IconText icon="bell-outline" iconColor={C.dim} color={C.dim} size={11} style={{ marginTop: 6 }}>
          Podsjetit ćemo vas 60 i 30 dana prije isteka.
        </IconText>
      </Card>

      {/* novi dokument */}
      {!adding ? (
        <Btn title="Dodaj dokument" icon="plus" onPress={() => setAdding(true)} style={{ marginBottom: 6 }} />
      ) : (
        <Card style={{ borderColor: C.sky }}>
          <Text style={{ color: C.text, fontWeight: '900', marginBottom: 8 }}>Novi dokument</Text>
          <Chips label="Vrsta" options={TYPES.map((t) => ({ value: t, label: t }))} value={type} onChange={setType} />
          <Field label="Broj dokumenta (neobavezno)" value={docNumber} onChangeText={setDocNumber} placeholder="npr. 10294/B" maxLength={60} />
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>Vrijedi do (neobavezno)</Text>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginBottom: 10, backgroundColor: C.bg }}
          >
            <IconText icon="calendar-month-outline" color={expires ? C.text : C.dim} size={14}>
              {expires ? showDate(toIso(expires)) : 'Odaberite datum isteka'}
            </IconText>
          </Pressable>
          {expires ? (
            <Pressable onPress={() => setExpires(null)} style={{ marginTop: -6, marginBottom: 10 }}>
              <IconText icon="close" iconColor={C.dim} color={C.dim} size={11}>Ukloni datum (dokument bez roka)</IconText>
            </Pressable>
          ) : null}
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 10 }}>
            Zdravstvene dokumente (sanitarna iskaznica, liječnički pregled) aplikacija ne pohranjuje.
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
            <Btn title="Odustani" small variant="ghost" onPress={resetForm} disabled={busy} />
            <Btn title="Odaberi datoteku i pošalji" icon="paperclip" small onPress={upload} loading={busy} />
          </View>
          <DatePickerModal
            visible={pickerOpen}
            value={expires}
            min={startOfToday()}
            max={new Date(new Date().getFullYear() + 15, 11, 31)}
            title="Dokument vrijedi do"
            onPick={setExpires}
            onClose={() => setPickerOpen(false)}
          />
        </Card>
      )}

      <Title icon="folder-outline">Moji dokumenti</Title>
      {certs.length === 0 ? <Empty text="Još niste učitali nijedan dokument." /> : certs.map((c) => {
        const v = validity(c.expires_on);
        const r = REVIEW[c.status];
        return (
          <Card key={c.id} style={{ borderLeftWidth: 4, borderLeftColor: v.color, opacity: c.status === 'rejected' ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <Text style={{ color: C.text, fontWeight: '900', fontSize: 16, flex: 1 }}>{c.type}</Text>
              <Badge text={r.text} icon={c.status === 'approved' ? 'check-decagram-outline' : c.status === 'pending' ? 'timer-sand' : 'close-circle-outline'} color={r.color} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <Badge text={v.text} icon={v.days == null ? 'infinity' : v.days < 0 ? 'calendar-remove-outline' : v.days <= 60 ? 'calendar-alert' : 'calendar-check-outline'} color={v.color} />
              {c.expires_on ? <Text style={{ color: C.muted, fontSize: 12 }}>Vrijedi do {showDate(c.expires_on)}</Text> : null}
            </View>
            {c.doc_number ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>Br. dokumenta: {c.doc_number}</Text> : null}
            {c.status === 'rejected' ? (
              <Text style={{ color: C.red, fontSize: 11, marginTop: 4 }}>Administrator nije prihvatio dokument. Učitajte jasniju ili važeću verziju.</Text>
            ) : null}
            {v.days != null && v.days < 0 ? (
              <Text style={{ color: C.red, fontSize: 11, marginTop: 4 }}>Istekao dokument ne računa se za značku VERIFICIRAN. Učitajte obnovljeni.</Text>
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <Btn title="Pogledaj" icon="eye-outline" small variant="ghost" onPress={() => openStored('certificates', c.file_path).catch((e) => Alert.alert('Greška', errorText(e)))} />
              <Btn title="Obriši" icon="trash-can-outline" small variant="danger" onPress={() => remove(c)} />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
