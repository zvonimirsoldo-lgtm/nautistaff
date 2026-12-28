import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Stars } from '../../ratings';
import { Badge, Btn, Card, Empty, Screen, TabBar, Title, useToast } from '../../components';
import { openStored } from '../../files';
import { C } from '../../theme';
import { RegistryBox, RegistryInfo } from '../../registry';
import { errorText } from '../../utils';
import { IconName, IconText } from '../../icons';
import UsersScreen from './UsersScreen';
import AdminJobsScreen from './AdminJobsScreen';
import JobCard, { FeedJob } from '../JobCard';
import { Icon } from '../../icons';

type Tab = 'certs' | 'companies' | 'reports' | 'jobs' | 'users';
type Feedback = {
  id: string; kind: 'bug' | 'idea' | 'other'; message: string; role: string; app_version: string; platform: string;
  status: 'new' | 'done'; created_at: string; profiles: { full_name: string } | null;
};
const FB_KIND: Record<string, { label: string; color: string; icon: IconName }> = {
  bug: { label: 'Greška', get color() { return C.red; }, icon: 'bug-outline' },
  idea: { label: 'Prijedlog', get color() { return C.amberLight; }, icon: 'lightbulb-on-outline' },
  other: { label: 'Ostalo', get color() { return C.sky; }, icon: 'chat-outline' },
};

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
  rating_id?: string | null;
  ratings?: { stars: number; comment: string; tags: string[]; hidden: boolean;
    ratee: { full_name: string } | null; rater: { full_name: string } | null } | null;
};

// Administratorski dio: provjera licenci (plava značka) i verifikacija tvrtki
export default function AdminApp() {
  const [tab, setTab] = useState<Tab>(Platform.OS === 'web' ? 'users' : 'certs');
  const [certs, setCerts] = useState<PendingCert[]>([]);
  const [companies, setCompanies] = useState<PendingCompany[]>([]);
  const [reports, setReports] = useState<OpenReport[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [view, setView] = useState<{ report: OpenReport; job: FeedJob; owner: string; created: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const [c, co, rp, fb] = await Promise.all([
      supabase.from('certificates').select('id, type, file_path, expires_on, doc_number, created_at, profiles(full_name)')
        .eq('status', 'pending').order('created_at'),
      supabase.from('companies').select('id, name, oib, base, fleet, registry_ok, registry_name, registry_short_name, registry_mbs, registry_status, registry_address, registry_legal_form, registry_checked_at').eq('verified', false).order('created_at'),
      supabase.from('reports')
        .select('id, reason, details, created_at, job_id, reported_user_id, jobs(title, status), reporter:profiles!reports_reporter_id_fkey(full_name), reported:profiles!reports_reported_user_id_fkey(full_name), rating_id, ratings(stars, comment, tags, hidden, ratee:profiles!ratings_ratee_id_fkey(full_name), rater:profiles!ratings_rater_id_fkey(full_name))')
        .eq('status', 'open').order('created_at'),
      supabase.from('feedback').select('id, kind, message, role, app_version, platform, status, created_at, profiles(full_name)')
        .order('created_at', { ascending: false }).limit(200),
    ]);
    setFeedback((fb.data ?? []) as unknown as Feedback[]);
    setReports((rp.data ?? []) as unknown as OpenReport[]);
    setCerts((c.data ?? []) as unknown as PendingCert[]);
    setCompanies((co.data ?? []) as PendingCompany[]);
  }, []);

  useEffect(() => { load(); }, [load]);
  const newFeedback = feedback.filter((f) => f.status === 'new').length;

  async function decideCert(id: string, status: 'approved' | 'rejected') {
    const { error } = await supabase.from('certificates').update({ status }).eq('id', id);
    if (error) Alert.alert('Greška', errorText(error));
    else toast(status === 'approved' ? 'Odobreno – osoba dobiva oznaku Verificiran' : 'Odbijeno');
    load();
  }

  async function setFeedbackStatus(id: string, status: 'new' | 'done') {
    const { error } = await supabase.from('feedback').update({ status }).eq('id', id);
    if (error) Alert.alert('Greška', errorText(error));
    load();
  }

  function deleteFeedback(id: string) {
    Alert.alert('Obrisati poruku?', 'Poruka se trajno briše.', [
      { text: 'Odustani', style: 'cancel' },
      { text: 'Obriši', style: 'destructive', onPress: async () => {
        const { error } = await supabase.from('feedback').delete().eq('id', id);
        if (error) Alert.alert('Greška', errorText(error));
        load();
      } },
    ]);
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

  // otvori prijavljeni oglas (isti prikaz kao kod posade + podaci za admina)
  async function openJob(r: OpenReport) {
    if (!r.job_id) return;
    const { data, error } = await supabase.from('jobs')
      .select('*, companies(name, verified, rating, rating_count, logo_path, registry_ok, profiles(full_name))')
      .eq('id', r.job_id).maybeSingle();
    if (error) return Alert.alert('Greška', errorText(error));
    if (!data) return Alert.alert('Oglas nije pronađen', 'Oglas je u međuvremenu obrisan.');
    const d = data as any;
    const co = d.companies ?? {};
    const job: FeedJob = {
      ...d,
      company_name: co.name ?? '(nepoznata tvrtka)',
      company_verified: !!co.verified,
      company_rating: co.rating ?? null,
      company_registry: !!co.registry_ok,
      company_logo: co.logo_path ?? null,
      company_rating_count: co.rating_count ?? 0,
      distance_km: null,
      my_application_status: null,
      conflict: null,
      job_status: d.status,
    };
    setView({ report: r, job, owner: co.profiles?.full_name ?? '', created: d.created_at });
  }

  // ocjena: sakrij (ne broji se u prosjek i ne prikazuje) ili vrati
  async function setRatingHidden(r: OpenReport, hidden: boolean) {
    if (!r.rating_id) return;
    const { error } = await supabase.rpc('admin_set_rating_hidden', { p_rating: r.rating_id, p_hidden: hidden, p_reason: r.reason });
    if (error) return Alert.alert('Greška', errorText(error));
    if (hidden) await supabase.from('reports').update({ status: 'resolved' }).eq('id', r.id);
    load();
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
      {tab === 'users' ? <UsersScreen /> : tab === 'jobs' ? <AdminJobsScreen /> : (
      <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}>
        {tab === 'reports' ? (
          <>
            <Title>Prijavljeni sadržaj ({reports.length})</Title>
            {reports.length === 0 ? <Empty text="Nema otvorenih prijava." /> : reports.map((r) => (
              <Card key={r.id} style={{ borderColor: 'rgba(248,113,113,0.5)' }}>
                <IconText icon="flag-outline" iconColor={C.red} color={C.red} size={14} bold>{r.reason}</IconText>
                <Text style={{ color: C.text, marginTop: 4 }}>
                  {r.rating_id ? `Ocjena: ${r.ratings?.rater?.full_name ?? '?'} → ${r.ratings?.ratee?.full_name ?? '?'}`
                    : r.job_id ? `Oglas: ${r.jobs?.title ?? '(obrisan)'}` : `Korisnik: ${r.reported?.full_name ?? '(obrisan)'}`}
                </Text>
                {r.rating_id && r.ratings ? (
                  <View style={{ borderLeftWidth: 3, borderLeftColor: C.amberLight, paddingLeft: 8, marginTop: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Stars value={r.ratings.stars} size={13} />{r.ratings.hidden ? <Text style={{ color: C.dim, fontSize: 12 }}>(sakrivena)</Text> : null}</View>
                    {r.ratings.comment ? <Text style={{ color: C.text, marginTop: 2 }}>„{r.ratings.comment}”</Text> : null}
                    {r.ratings.tags?.length ? <Text style={{ color: C.muted, fontSize: 12 }}>{r.ratings.tags.join(' · ')}</Text> : null}
                  </View>
                ) : r.rating_id ? <Text style={{ color: C.dim, fontSize: 12 }}>(ocjena je obrisana)</Text> : null}
                {r.details ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>„{r.details}"</Text> : null}
                <Text style={{ color: C.dim, fontSize: 11, marginTop: 4 }}>
                  Prijavio: {r.reporter?.full_name ?? '(obrisan račun)'} · {new Date(r.created_at).toLocaleString('hr-HR')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                  {r.rating_id && r.ratings ? (
                    <Btn title={r.ratings.hidden ? 'Vrati ocjenu' : 'Sakrij ocjenu'} small variant={r.ratings.hidden ? 'ghost' : 'danger'}
                      onPress={() => setRatingHidden(r, !r.ratings!.hidden)} />
                  ) : null}
                  {r.job_id && r.jobs ? <Btn title="Pogledaj oglas" icon="eye-outline" small variant="ghost" onPress={() => openJob(r)} /> : null}
                  {r.job_id && r.jobs?.status === 'active' ? <Btn title="Ukloni oglas" small variant="danger" onPress={() => removeJob(r)} /> : null}
                  <Btn title="Riješeno" icon="check" small variant="green" onPress={() => resolveReport(r.id)} />
                </View>
              </Card>
            ))}

            {/* DOJMOVI I GREŠKE od korisnika */}
            <Title icon="message-alert-outline">Dojmovi i greške ({newFeedback} {newFeedback === 1 ? 'nova' : 'novih'})</Title>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: -6, marginBottom: 6 }}>
              <Btn title={showDone ? 'Sakrij riješene' : 'Prikaži i riješene'} small variant="ghost" onPress={() => setShowDone((v) => !v)} />
            </View>
            {feedback.filter((f) => showDone || f.status === 'new').length === 0 ? <Empty text="Nema novih poruka." /> : feedback
              .filter((f) => showDone || f.status === 'new')
              .map((f) => {
                const k = FB_KIND[f.kind] ?? FB_KIND.other;
                return (
                  <Card key={f.id} style={[{ borderColor: f.status === 'new' ? 'rgba(56,189,248,0.45)' : C.border }, f.status === 'done' && { opacity: 0.6 }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Badge text={k.label} color={k.color} icon={k.icon} />
                      <Text style={{ color: C.dim, fontSize: 11 }}>{new Date(f.created_at).toLocaleString('hr-HR')}</Text>
                    </View>
                    <Text style={{ color: C.text, marginTop: 8, lineHeight: 20 }} selectable>{f.message}</Text>
                    <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
                      {f.profiles?.full_name ?? '(obrisan račun)'} · {f.role === 'employer' ? 'poslodavac' : f.role === 'worker' ? 'posada' : f.role || '-'} · {f.platform} · {f.app_version}
                    </Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                      <Btn title="Obriši" small variant="ghost" onPress={() => deleteFeedback(f.id)} />
                      {f.status === 'new'
                        ? <Btn title="Riješeno" icon="check" small variant="green" onPress={() => setFeedbackStatus(f.id, 'done')} />
                        : <Btn title="Vrati u nove" small variant="ghost" onPress={() => setFeedbackStatus(f.id, 'new')} />}
                    </View>
                  </Card>
                );
              })}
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
        {/* privatnost, odjava i verzija: profil gore desno (i na mobitelu) */}
      </Screen>
      )}
      {/* PREGLED PRIJAVLJENOG OGLASA */}
      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 14 }}>
          <View style={{ width: '100%', maxWidth: 560, maxHeight: '92%', alignSelf: 'center', backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Prijavljeni oglas</Text>
              <Pressable onPress={() => setView(null)} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
            </View>
            {view ? (
              <ScrollView contentContainerStyle={{ padding: 14 }}>
                <View style={{ borderLeftWidth: 3, borderLeftColor: C.red, paddingLeft: 10, marginBottom: 12 }}>
                  <Text style={{ color: C.red, fontWeight: '700' }}>{view.report.reason}</Text>
                  {view.report.details ? <Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>„{view.report.details}"</Text> : null}
                  <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>
                    Prijavio: {view.report.reporter?.full_name ?? '(obrisan račun)'} · {new Date(view.report.created_at).toLocaleString('hr-HR')}
                  </Text>
                </View>
                <JobCard job={view.job} now={Date.now()} applying={false} onApply={() => {}} preview />
                <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>
                  Objavio: {view.owner || '—'} ({view.job.company_name}) · {view.created ? new Date(view.created).toLocaleString('hr-HR') : ''}
                </Text>
                <Text style={{ color: C.dim, fontSize: 12, marginTop: 2 }}>
                  Popunjeno {view.job.filled}/{view.job.spots} · oglas istječe {new Date(view.job.expires_at).toLocaleString('hr-HR')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                  {view.job.job_status === 'active'
                    ? <Btn title="Ukloni oglas" small variant="danger" onPress={() => { const r = view.report; setView(null); removeJob(r); }} />
                    : null}
                  <Btn title="Riješeno" icon="check" small variant="green" onPress={() => { const id = view.report.id; setView(null); resolveReport(id); }} />
                  <Btn title="Zatvori" small variant="ghost" onPress={() => setView(null)} />
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
      <TabBar
        tabs={[
          { id: 'certs', label: 'Dokumenti', icon: 'certificate-outline', badge: certs.length },
          { id: 'companies', label: 'Tvrtke', icon: 'ship-wheel', badge: companies.length },
          { id: 'reports', label: 'Prijave', icon: 'flag-outline', badge: reports.length + newFeedback },
          { id: 'jobs', label: 'Oglasi', icon: 'briefcase-outline' },
          { id: 'users', label: 'Korisnici', icon: 'account-group-outline' },
        ]}
        active={tab}
        onChange={setTab}
      />
    </View>
  );
}
