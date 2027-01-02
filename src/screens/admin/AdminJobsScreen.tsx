// ADMIN: SVI OGLASI (v2.45) – pregled svih oglasa (svi statusi) i brisanje.
// Brisanjem oglasa brišu se i prijave te ocjene te suradnje (prosjek se preračuna);
// poslodavac dobiva obavijest, a radnja ide u administratorski zapisnik.
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { translateToEn } from '../../translate';
import { Badge, Btn, Card, Chips, Empty, Screen, Title, useToast } from '../../components';
import { C } from '../../theme';
import { Icon, IconName, IconText } from '../../icons';
import { categoryName, errorText, formatPay, formatRange } from '../../utils';

type AdminJob = {
  id: string; title: string; category: string; location_name: string; status: string;
  start_at: string; end_at: string | null; expires_at: string; created_at: string;
  spots: number; filled: number; pay_amount: number; pay_unit: string;
  company_id: string; company_name: string; company_verified: boolean; owner_id: string;
  applications: number; ratings: number; reports: number;
};

const STATUS: Record<string, { label: string; color: string; icon: IconName }> = {
  active: { label: 'Aktivan', get color() { return C.green; }, icon: 'access-point' },
  filled: { label: 'Popunjen', get color() { return C.sky; }, icon: 'anchor' },
  closed: { label: 'Zatvoren', get color() { return C.dim; }, icon: 'archive-outline' },
};

export default function AdminJobsScreen() {
  const toast = useToast();
  const [rows, setRows] = useState<AdminJob[] | null>(null);
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [del, setDel] = useState<AdminJob | null>(null);
  const [reason, setReason] = useState('');
  // v2.53: razlog i na engleskom (poslodavac s engleskim jezikom); prvi klik prevede, drugi briše
  const [reasonEn, setReasonEn] = useState('');
  const [trFrom, setTrFrom] = useState<string | null>(null);
  const [trBusy, setTrBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_jobs', { p_status: status || null, p_search: search.trim() || null });
    if (error) { Alert.alert('Greška', errorText(error)); setRows([]); return; }
    setRows((data ?? []) as AdminJob[]);
  }, [status, search]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);

  async function translateReason() {
    setTrBusy(true);
    try {
      const [t] = await translateToEn([reason]);
      setReasonEn(t.slice(0, 200));
    } catch (e) {
      Alert.alert('Prijevod nije uspio', `${errorText(e)}\n\nMožete sami upisati engleski razlog.`);
    } finally { setTrFrom(reason.trim()); setTrBusy(false); }
  }
  async function doDelete() {
    if (!del) return;
    if (reason.trim() && trFrom === null) { await translateReason(); return; }   // prvo pokaži prijevod
    setBusy(true);
    const { error } = await supabase.rpc('admin_delete_job', { p_job: del.id, p_reason: reason.trim(), p_reason_en: reasonEn.trim() || null });
    setBusy(false);
    if (error) return Alert.alert('Greška', errorText(error));
    toast('Oglas je obrisan');
    closeDel();
    load();
  }
  function closeDel() { setDel(null); setReason(''); setReasonEn(''); setTrFrom(null); }

  const d = (iso: string) => new Date(iso).toLocaleDateString('hr-HR');

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
      <Title icon="briefcase-outline">Svi oglasi{rows ? ` (${rows.length})` : ''}</Title>
      <TextInput value={search} onChangeText={setSearch} placeholder="Traži po naslovu, tvrtki ili mjestu" placeholderTextColor={C.dim}
        style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, color: C.text, marginBottom: 8 }} />
      <Chips value={status} onChange={setStatus}
        options={[
          { value: '', label: 'Svi' },
          { value: 'active', label: 'Aktivni', icon: 'access-point' },
          { value: 'filled', label: 'Popunjeni', icon: 'anchor' },
          { value: 'closed', label: 'Zatvoreni', icon: 'archive-outline' },
        ]} />

      {rows === null ? <Text style={{ color: C.dim }}>Učitavanje…</Text>
        : rows.length === 0 ? <Empty text="Nema oglasa za odabrani filter." />
        : rows.map((j) => {
          const st = STATUS[j.status] ?? { label: j.status, color: C.dim, icon: 'help-circle-outline' as IconName };
          return (
            <Card key={j.id}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>{j.title}</Text>
                  <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={1}>{j.company_name}{j.company_verified ? ' · verificiran' : ''}</Text>
                </View>
                <Badge text={st.label} color={st.color} icon={st.icon} />
              </View>
              <View style={{ marginTop: 6, gap: 2 }}>
                <IconText icon="map-marker-outline" size={13}>{j.location_name}</IconText>
                <IconText icon="calendar-outline" size={13}>{`${categoryName(j.category)} · ${formatRange(j.start_at, j.end_at)}`}</IconText>
                <IconText icon="cash" size={13}>{`${formatPay(j.pay_amount, j.pay_unit)} · mjesta ${j.filled}/${j.spots}`}</IconText>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
                <Text style={{ color: C.dim, fontSize: 12 }}>Objavljen {d(j.created_at)}</Text>
                <Text style={{ color: C.dim, fontSize: 12 }}>Prijave: {j.applications}</Text>
                <Text style={{ color: C.dim, fontSize: 12 }}>Ocjene: {j.ratings}</Text>
                {j.reports ? <Text style={{ color: C.orange, fontSize: 12, fontWeight: '700' }}>Prijavljen sadržaj: {j.reports}</Text> : null}
              </View>
              <Btn title="Obriši oglas" icon="trash-can-outline" variant="ghost" small onPress={() => { setReason(''); setDel(j); }} style={{ marginTop: 10, alignSelf: 'flex-end' }} />
            </Card>
          );
        })}

      <Modal visible={!!del} transparent animationType="fade" onRequestClose={closeDel}>
        <Pressable onPress={() => !busy && closeDel()} style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.6)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 18, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Icon name="trash-can-outline" size={20} color={C.red} style={{ marginRight: 8 }} />
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, flex: 1 }}>Obrisati oglas?</Text>
            </View>
            {del ? (
              <>
                <Text style={{ color: C.text, fontWeight: '700' }}>{del.title}</Text>
                <Text style={{ color: C.muted, fontSize: 13, marginBottom: 10 }}>{del.company_name}</Text>
                <Text style={{ color: C.muted, fontSize: 13, marginBottom: 10 }}>
                  Trajno se brišu oglas, {del.applications} prijava i {del.ratings} ocjena iz te suradnje. Prosjek ocjena se preračuna.
                  Poslodavac dobiva obavijest s razlogom. Brisanje se ne može vratiti.
                </Text>
                <TextInput value={reason} onChangeText={setReason} maxLength={200} placeholder="Razlog (vidi ga poslodavac), npr. testni oglas"
                  placeholderTextColor={C.dim}
                  style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, color: C.text, marginBottom: 12 }} />
                {trFrom !== null ? (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <Icon name="translate" size={15} color={C.sky} style={{ marginRight: 6 }} />
                      <Text style={{ color: C.text, fontWeight: '700', fontSize: 13, flex: 1 }}>Razlog na engleskom (provjerite)</Text>
                      <Pressable onPress={translateReason} hitSlop={8} disabled={trBusy}>
                        <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }}>{trBusy ? 'Prevodim…' : 'Prevedi ponovno'}</Text>
                      </Pressable>
                    </View>
                    {trFrom !== reason.trim() ? <Text style={{ color: C.amberLight, fontSize: 12, marginBottom: 4 }}>Hrvatski razlog je promijenjen – kliknite „Prevedi ponovno”.</Text> : null}
                    <TextInput value={reasonEn} onChangeText={setReasonEn} maxLength={200} placeholder="Reason in English" placeholderTextColor={C.dim}
                      style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, color: C.text, marginBottom: 12 }} />
                  </>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Btn title="Odustani" variant="ghost" onPress={closeDel} style={{ flex: 1 }} />
                  <Btn title={reason.trim() && trFrom === null ? 'Dalje' : 'Obriši'} icon={reason.trim() && trFrom === null ? 'translate' : 'trash-can-outline'} variant="danger" loading={busy || trBusy} onPress={doDelete} style={{ flex: 1 }} />
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
