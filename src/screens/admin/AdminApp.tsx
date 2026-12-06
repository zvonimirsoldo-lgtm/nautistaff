import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Empty, Screen, TabBar, Title, useToast } from '../../components';
import { openStored } from '../../files';
import { logout } from '../../push';
import { C } from '../../theme';
import { versionLabel } from '../../updates';
import { PrivacySection } from '../../privacy';
import { RegistryBox, RegistryInfo } from '../../registry';
import { useAuth } from '../../auth';
import { errorText } from '../../utils';
import { IconText } from '../../icons';
import UsersScreen from './UsersScreen';
import { useWideWeb } from '../../webui';

type Tab = 'certs' | 'companies' | 'reports' | 'users';

type PendingCert = {
  id: string; type: string; file_path: string; expires_on: string | null; doc_number: string | null; created_at: string;
  profiles: { full_name: string } | null;
};
type PendingCompany = RegistryInfo & { id: string; name: string; base: string; fleet: string };
type OpenReport = {
  id: string; reason: string; details: string; created_at: string; job_id: string | null; reported_user_id: string | null;
  jobs: { title: string; status: string } | null;
  reporter: { full_name: string } | null;
  reported: { full_name: string } | null;
};

// Administratorski dio: provjera licenci (plava značka) i verifikacija tvrtki
export default function AdminApp() {
  const [tab, setTab] = useState<Tab>(Platform.OS === 'web' ? 'users' : 'certs');
  const [certs, setCerts] = useState<PendingCert[]>([]);
  const [companies, setCompanies] = useState<PendingCompany[]>([]);
  const [reports, setReports] = useState<OpenReport[]>([]);
  const { profile } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();
  const wide = useWideWeb();

  const load = useCallback(async () => {
    const [c, co, rp] = await Promise.all([
      supabase.from('certificates').select('id, type, file_path, expires_on, doc_number, created_at, profiles(full_name)')
        .eq('status', 'pending').order('created_at'),
      supabase.from('companies').select('id, name, oib, base, fleet, registry_ok, registry_name, registry_short_name, registry_mbs, registry_status, registry_address, registry_legal_form, registry_checked_at').eq('verified', false).order('created_at'),
      supabase.from('reports')
        .select('id, reason, details, created_at, job_id, reported_user_id, jobs(title, status), reporter:profiles!reports_reporter_id_fkey(full_name), reported:profiles!reports_reported_user_id_fkey(full_name)')
        .eq('status', 'open').order('created_at'),
    ]);
    setReports((rp.data ?? []) as unknown as OpenReport[]);
    setCerts((c.data ?? []) as unknown as PendingCert[]);
    setCompanies((co.data ?? []) as PendingCompany[]);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function decideCert(id: string, status: 'approved' | 'rejected') {
    const { error } = await supabase.from('certificates').update({ status }).eq('id', id);
    if (error) Alert.alert('Greška', errorText(error));
    else toast(status === 'approved' ? 'Odobreno – osoba dobiva oznaku Verificiran' : 'Odbijeno');
    load();
  }

  async function resolveReport(id: string) {
    const { error } = await supabase.from('reports').update({ status: 'resolved' }).eq('id', id);
    if (error) Alert.alert('Greška', errorText(error));
    load();
  }

  function removeJob(r: OpenReport) {
    Alert.alert('Ukloniti oglas?', r.jobs?.title ?? '', [
      { text: 'Odustani', style: 'cancel' },
      {
        text: 'Ukloni', style: 'destructive', onPress: async () => {
          const { error } = await supabase.from('jobs').update({ status: 'closed' }).eq('id', r.job_id as string);
          if (error) return Alert.alert('Greška', errorText(error));
          await resolveReport(r.id);
          toast('Oglas uklonjen iz ponuda');
        },
      },
    ]);
  }

  async function verifyCompany(id: string) {
    const { data, error } = await supabase.from('companies').update({ verified: true }).eq('id', id).select('owner_id').maybeSingle();
    if (error) Alert.alert('Greška', errorText(error));
    else {
      toast('Tvrtka verificirana');
      if (data?.owner_id) supabase.rpc('admin_log', { p_action: 'verify_company', p_target: data.owner_id, p_reason: '' });
    }
    load();
  }

  return (
    <View style={{ flex: 1 }}>
      {tab === 'users' ? <UsersScreen /> : (
      <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
        {tab === 'reports' ? (
          <>
            <Title>Prijavljeni sadržaj ({reports.length})</Title>
            {reports.length === 0 ? <Empty text="Nema otvorenih prijava." /> : reports.map((r) => (
              <Card key={r.id} style={{ borderColor: 'rgba(248,113,113,0.5)' }}>
                <IconText icon="flag-outline" iconColor={C.red} color={C.red} size={14} bold>{r.reason}</IconText>
                <Text style={{ color: C.text, marginTop: 4 }}>
                  {r.job_id ? `Oglas: ${r.jobs?.title ?? '(obrisan)'}` : `Korisnik: ${r.reported?.full_name ?? '(obrisan)'}`}
                </Text>
                {r.details ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>„{r.details}"</Text> : null}
                <Text style={{ color: C.dim, fontSize: 11, marginTop: 4 }}>
                  Prijavio: {r.reporter?.full_name ?? '(obrisan račun)'} · {new Date(r.created_at).toLocaleString('hr-HR')}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                  {r.job_id && r.jobs?.status === 'active' ? <Btn title="Ukloni oglas" small variant="danger" onPress={() => removeJob(r)} /> : null}
                  <Btn title="Riješeno" icon="check" small variant="green" onPress={() => resolveReport(r.id)} />
                </View>
              </Card>
            ))}
          </>
        ) : tab === 'certs' ? (
          <>
            <Title>Dokumenti na provjeri ({certs.length})</Title>
            {certs.length === 0 ? <Empty text="Nema dokumenata za provjeru." /> : certs.map((c) => (
              <Card key={c.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: C.text, fontWeight: '800' }}>{c.profiles?.full_name || 'Radnik'}</Text>
                  <Badge text={c.type} color={C.amberLight} />
                </View>
                {c.expires_on ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>Vrijedi do: {c.expires_on.split('-').reverse().join('.')}.</Text> : null}
                {c.doc_number ? <Text style={{ color: C.muted, fontSize: 12 }}>Br. dokumenta: {c.doc_number} (usporedite s datotekom)</Text> : null}
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                  <Btn title="Pogledaj" small variant="ghost" onPress={() => openStored('certificates', c.file_path).catch((e) => Alert.alert('Greška', errorText(e)))} />
                  <Btn title="Odbij" small variant="danger" onPress={() => decideCert(c.id, 'rejected')} />
                  <Btn title="Odobri" icon="check" small variant="green" onPress={() => decideCert(c.id, 'approved')} />
                </View>
              </Card>
            ))}
          </>
        ) : (
          <>
            <Title>Neverificirane tvrtke ({companies.length})</Title>
            {companies.length === 0 ? <Empty text="Sve tvrtke su verificirane." /> : companies.map((c) => (
              <Card key={c.id}>
                <Text style={{ color: C.text, fontWeight: '800' }}>{c.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>OIB: {c.oib || 'nije upisan'} · {c.base || '-'}</Text>
                {c.fleet ? <Text style={{ color: C.dim, fontSize: 12 }}>{c.fleet}</Text> : null}
                <View style={{ marginTop: 8 }}><RegistryBox info={c} /></View>
                <Btn title="Verificiraj" icon="ship-wheel" small variant="green" onPress={() => verifyCompany(c.id)} style={{ alignSelf: 'flex-end', marginTop: 8 }} />
              </Card>
            ))}
          </>
        )}
        {/* na računalu su privatnost i odjava u profilu gore desno */}
        {!wide ? (
          <>
            {profile ? (
              <>
                <Title>Privatnost i račun</Title>
                <PrivacySection userId={profile.id} role="admin" />
              </>
            ) : null}
            <Btn title="Odjava" variant="ghost" onPress={logout} style={{ marginTop: 24 }} />
            <Text style={{ color: C.dim, fontSize: 10, textAlign: 'center', marginTop: 12 }}>Verzija aplikacije: {versionLabel()}</Text>
          </>
        ) : null}
      </Screen>
      )}
      <TabBar
        tabs={[
          { id: 'certs', label: 'Dokumenti', icon: 'certificate-outline', badge: certs.length },
          { id: 'companies', label: 'Tvrtke', icon: 'ship-wheel', badge: companies.length },
          { id: 'reports', label: 'Prijave', icon: 'flag-outline', badge: reports.length },
          { id: 'users', label: 'Korisnici', icon: 'account-group-outline' },
        ]}
        active={tab}
        onChange={setTab}
      />
    </View>
  );
}
