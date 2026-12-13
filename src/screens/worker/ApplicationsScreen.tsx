import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Chips, Empty, Screen, Title } from '../../components';
import { C } from '../../theme';
import { errorText, formatPay, one, parseTs } from '../../utils';
import ContactBox from '../../contact';
import { WORKER_NOTICE } from '../../legal';
import { Icon, IconText } from '../../icons';
import { JobInfo } from '../JobCard';
import { PendingRatings } from '../../ratings';

type Co = { id: string; name: string; logo_path?: string | null; verified?: boolean; registry_ok?: boolean; rating?: number | null; rating_count?: number | null };
type Row = {
  id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed' | 'quit';
  created_at: string;
  jobs: {
    title: string; location_name: string; start_at: string; end_at: string; pay_amount: number; pay_unit: string; contract?: string | null; contract_months?: number | null;
    company_id?: string | null; vessel?: string | null; vessel_type?: string | null; vessel_length?: number | null; vessel_guests?: number | null;
    duration?: string | null; licence?: string | null; spots?: number; filled?: number; tips?: boolean; is_vip?: boolean; status?: string;
    crew_cabin?: string | null; food?: string | null; food_allowance?: number | null; notes?: string | null;
    companies: Co | Co[] | null;
  } | null;
};

const STATUS = {
  pending: { text: 'Čeka odgovor', color: C.sky },
  accepted: { text: 'Prihvaćeno', color: C.green },
  rejected: { text: 'Nije odabrano', color: C.dim },
  withdrawn: { text: 'Povučeno', color: C.dim },
  cancelled: { text: 'Otkazano', color: C.dim },
  closed: { text: 'Oglas popunjen', color: C.dim },
  quit: { text: 'Odustali ste', color: C.amberLight },
};

// odustati od prihvaćenog posla može se najkasnije 48 h prije polaska
const QUIT_LIMIT_MS = 48 * 3600 * 1000;

export default function ApplicationsScreen(props: { userId: string; refreshKey: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<'current' | 'past'>('current');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('applications')
      .select('id, status, created_at, jobs(title, location_name, start_at, end_at, pay_amount, pay_unit, contract, contract_months, company_id, vessel, vessel_type, vessel_length, vessel_guests, duration, licence, spots, filled, tips, is_vip, status, crew_cabin, food, food_allowance, notes, companies(id, name, logo_path, verified, registry_ok, rating, rating_count))')
      .eq('worker_id', props.userId)
      .neq('status', 'withdrawn')
      .order('created_at', { ascending: false });
    if (!error) setRows((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [props.userId]);

  useEffect(() => { load(); }, [load, props.refreshKey]);
  const [rk, setRk] = useState(0);   // osvježavanje kartica "Ocijeni"
  const [noticeOpen, setNoticeOpen] = useState<string | null>(null);   // pravna napomena (vaga)

  async function withdraw(id: string) {
    const { error } = await supabase.rpc('withdraw_application', { p_application_id: id });
    if (error) Alert.alert('Greška', errorText(error));
    load();
  }

  function quit(r: Row) {
    Alert.alert(
      'Odustati od posla?',
      'Poslodavac dobiva obavijest, a oglas se ponovno otvara za druge kandidate. ' +
        'Broj odustajanja vidljiv je poslodavcima uz vaše buduće prijave. Ovo se ne može poništiti.',
      [
        { text: 'Ne, ostajem', style: 'cancel' },
        {
          text: 'Odustajem', style: 'destructive', onPress: async () => {
            const { error } = await supabase.rpc('quit_job', { p_application_id: r.id });
            if (error) Alert.alert('Odustajanje nije moguće', errorText(error));
            load();
          },
        },
      ],
    );
  }

  // Aktualno = prijava još čeka (polazak nije prošao) ili posao na koji ste prihvaćeni još nije završio
  const nowTs = Date.now();
  const isCurrent = (r: Row) =>
    (r.status === 'pending' && !!r.jobs && parseTs(r.jobs.start_at) > nowTs)
    || (r.status === 'accepted' && !!r.jobs && parseTs(r.jobs.end_at) > nowTs);
  const current = rows.filter(isCurrent);
  const past = rows.filter((r) => !isCurrent(r));
  const shown = view === 'current' ? current : past;

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRk((k) => k + 1); setRefreshing(false); }}>
      <PendingRatings refreshKey={props.refreshKey + rk} />
      <Title>Moje prijave</Title>
      <Chips
        options={[
          { value: 'current', label: `Aktualne (${current.length})`, icon: 'compass-outline' },
          { value: 'past', label: `Prošle (${past.length})`, icon: 'treasure-chest-outline' },
        ]}
        value={view}
        onChange={setView}
      />
      {loading ? <Empty text="Učitavanje…" />
        : shown.length === 0 ? <Empty text={view === 'current' ? 'Nemate aktualnih prijava ni poslova.' : 'Ovdje će biti prošli poslovi i zatvorene prijave.'} />
        : shown.map((r) => {
            const job = r.jobs;
            const company = one(job?.companies);
            const st = STATUS[r.status];
            return (
              <Card key={r.id} style={r.status === 'accepted' ? { borderColor: C.green } : {}}>
                {/* vrh kao na oglasu: status prijave + plaća */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', rowGap: 6 }}>
                  <View style={{ marginRight: 8 }}><Badge text={st.text} color={st.color} /></View>
                  {job ? (
                    <View style={{ alignItems: 'flex-end', flexGrow: 1 }}>
                      <Text style={{ color: C.green, fontWeight: '800', fontSize: 18, textAlign: 'right' }}>{formatPay(job.pay_amount, job.pay_unit)}</Text>
                      {job.tips ? <Text style={{ color: C.dim, fontSize: 11 }}>+ napojnice</Text> : null}
                    </View>
                  ) : null}
                </View>
                {job ? (
                  <JobInfo hideSpots job={{
                    company_id: company?.id ?? job.company_id, company_name: company?.name ?? '', company_logo: company?.logo_path,
                    company_verified: !!company?.verified, company_registry: !!company?.registry_ok,
                    company_rating: company?.rating ?? null, company_rating_count: company?.rating_count ?? 0,
                    title: job.title, vessel: job.vessel ?? '', location_name: job.location_name, start_at: job.start_at, end_at: job.end_at,
                    duration: job.duration ?? '', licence: job.licence ?? '', spots: job.spots ?? 1, filled: job.filled ?? 0,
                    is_vip: !!job.is_vip, job_status: (job.status as any) ?? 'active',
                    vessel_type: job.vessel_type ?? null, vessel_length: job.vessel_length ?? null, vessel_guests: job.vessel_guests ?? null,
                    crew_cabin: job.crew_cabin ?? null, food: job.food ?? null, food_allowance: job.food_allowance ?? null,
                    contract: job.contract, contract_months: job.contract_months, notes: job.notes,
                  }} />
                ) : <Text style={{ color: C.dim, marginTop: 8 }}>Oglas više nije dostupan.</Text>}
                {r.status === 'closed' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>
                    Poslodavac je popunio ili zatvorio oglas prije odluke o vašoj prijavi.
                  </Text>
                )}
                {r.status === 'pending' && job && parseTs(job.start_at) <= nowTs && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>Polazak je prošao bez odgovora poslodavca.</Text>
                )}
                {r.status === 'cancelled' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>
                    Prijava je automatski otkazana jer ste u istom terminu prihvaćeni na drugom poslu.
                  </Text>
                )}
                {r.status === 'accepted' && (
                  <>
                    <IconText icon="party-popper" iconColor={C.green} color={C.green} size={12} style={{ marginTop: 6 }}>
                      Poslodavac vas je odabrao. Javite se za dogovor oko ukrcaja:
                    </IconText>
                    <ContactBox applicationId={r.id} label="KONTAKT POSLODAVCA" />
                    {noticeOpen === r.id ? (
                      <IconText icon="scale-balance" iconColor={C.dim} color={C.dim} size={11} style={{ marginTop: 6 }}>{WORKER_NOTICE}</IconText>
                    ) : null}
                    {job && parseTs(job.start_at) > nowTs && parseTs(job.start_at) - nowTs <= QUIT_LIMIT_MS ? (
                      <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
                        Do polaska je manje od 48 h. Ako ne možete doći, javite se poslodavcu telefonom.
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                      <Pressable onPress={() => setNoticeOpen(noticeOpen === r.id ? null : r.id)} hitSlop={10}
                        accessibilityLabel="Pravna napomena" style={{ padding: 6, borderRadius: 999, borderWidth: 1, borderColor: noticeOpen === r.id ? C.muted : C.border }}>
                        <Icon name="scale-balance" size={18} color={noticeOpen === r.id ? C.text : C.muted} />
                      </Pressable>
                      {job && parseTs(job.start_at) - nowTs > QUIT_LIMIT_MS ? (
                        <Btn title="Odustani od posla" small variant="ghost" onPress={() => quit(r)} />
                      ) : null}
                    </View>
                  </>
                )}
                {r.status === 'quit' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>Odustali ste od ovog posla nakon što ste bili prihvaćeni.</Text>
                )}
                {r.status === 'pending' && view === 'current' && (
                  <Btn title="Povuci prijavu" small variant="ghost" onPress={() => withdraw(r.id)} style={{ marginTop: 8, alignSelf: 'flex-end' }} />
                )}
              </Card>
            );
          })}
    </Screen>
  );
}
