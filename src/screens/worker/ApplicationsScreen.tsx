import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Chips, Empty, Screen, Title } from '../../components';
import { C } from '../../theme';
import { errorText, formatPay, one, parseTs } from '../../utils';
import ContactBox from '../../contact';
import { workerNotice } from '../../notices';
import { tr } from '../../i18n';
import { useMyLangs } from '../../languages';
import { Icon, IconText } from '../../icons';
import { JobInfo } from '../JobCard';
import { PendingRatings } from '../../ratings';

type Co = { id: string; name: string; logo_path?: string | null; verified?: boolean; registry_ok?: boolean; rating?: number | null; rating_count?: number | null };
type Row = {
  id: string;
  job_id?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed' | 'quit';
  created_at: string;
  jobs: {
    title: string; location_name: string; start_at: string; end_at: string; pay_amount: number; pay_unit: string; contract?: string | null; contract_months?: number | null;
    company_id?: string | null; vessel?: string | null; vessel_type?: string | null; vessel_length?: number | null; vessel_guests?: number | null;
    duration?: string | null; licence?: string | null; spots?: number; filled?: number; tips?: boolean; is_vip?: boolean; status?: string;
    crew_cabin?: string | null; food?: string | null; food_allowance?: number | null; notes?: string | null; lang_req?: unknown;
    companies: Co | Co[] | null;
  } | null;
};

const STATUS = {
  pending: { get text() { return tr('Čeka odgovor', 'Awaiting reply'); }, get color() { return C.sky; } },
  accepted: { get text() { return tr('Prihvaćeno', 'Accepted'); }, get color() { return C.green; } },
  rejected: { get text() { return tr('Nije odabrano', 'Not selected'); }, get color() { return C.dim; } },
  withdrawn: { get text() { return tr('Povučeno', 'Withdrawn'); }, get color() { return C.dim; } },
  cancelled: { get text() { return tr('Otkazano', 'Cancelled'); }, get color() { return C.dim; } },
  closed: { get text() { return tr('Oglas popunjen', 'Position filled'); }, get color() { return C.dim; } },
  quit: { get text() { return tr('Odustali ste', 'You withdrew'); }, get color() { return C.amberLight; } },
};

// Aktualno = prijava još čeka (polazak nije prošao) ili posao na koji ste prihvaćeni još nije završio
function isCurrentRow(r: Row) {
  const nowTs = Date.now();
  return (r.status === 'pending' && !!r.jobs && parseTs(r.jobs.start_at) > nowTs)
    || (r.status === 'accepted' && !!r.jobs && parseTs(r.jobs.end_at) > nowTs);
}

// odustati od prihvaćenog posla može se najkasnije 48 h prije polaska
const QUIT_LIMIT_MS = 48 * 3600 * 1000;

export default function ApplicationsScreen(props: { userId: string; refreshKey: number; focusJob?: string | null; focusRating?: string | null }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<'current' | 'past'>('current');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('applications')
      .select('id, job_id, status, created_at, jobs(title, location_name, start_at, end_at, pay_amount, pay_unit, contract, contract_months, company_id, vessel, vessel_type, vessel_length, vessel_guests, duration, licence, spots, filled, tips, is_vip, status, crew_cabin, food, food_allowance, notes, lang_req, companies(id, name, logo_path, verified, registry_ok, rating, rating_count))')
      .eq('worker_id', props.userId)
      .neq('status', 'withdrawn')
      .order('created_at', { ascending: false });
    if (!error) setRows((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [props.userId]);

  useEffect(() => { load(); }, [load, props.refreshKey]);
  // obavijest se odnosi na prošli posao (npr. ocjenjivanje) -> otvori "Prošle"
  const focusDone = React.useRef(false);
  useEffect(() => {
    if (loading || focusDone.current || !props.focusJob) return;
    focusDone.current = true;
    const r = rows.find((x) => x.job_id === props.focusJob);
    if (r) setView(isCurrentRow(r) ? 'current' : 'past');
  }, [loading, rows, props.focusJob]);
  const [rk, setRk] = useState(0);   // osvježavanje kartica "Ocijeni"
  const [noticeOpen, setNoticeOpen] = useState<string | null>(null);   // pravna napomena (vaga)
  const myLangs = useMyLangs(props.userId);

  async function withdraw(id: string) {
    const { error } = await supabase.rpc('withdraw_application', { p_application_id: id });
    if (error) Alert.alert(tr('Greška', 'Error'), errorText(error));
    load();
  }

  function quit(r: Row) {
    Alert.alert(
      tr('Odustati od posla?', 'Withdraw from the job?'),
      tr('Poslodavac dobiva obavijest, a oglas se ponovno otvara za druge kandidate. ' +
        'Broj odustajanja vidljiv je poslodavcima uz vaše buduće prijave. Ovo se ne može poništiti.',
        'The employer is notified and the job reopens for other candidates. ' +
        'The number of withdrawals is visible to employers with your future applications. This cannot be undone.'),
      [
        { text: tr('Ne, ostajem', 'No, I’ll stay'), style: 'cancel' },
        {
          text: tr('Odustajem', 'Withdraw'), style: 'destructive', onPress: async () => {
            const { error } = await supabase.rpc('quit_job', { p_application_id: r.id });
            if (error) Alert.alert(tr('Odustajanje nije moguće', 'Cannot withdraw'), errorText(error));
            load();
          },
        },
      ],
    );
  }

  const nowTs = Date.now();
  const isCurrent = isCurrentRow;
  const current = rows.filter(isCurrent);
  const past = rows.filter((r) => !isCurrent(r));
  // otvoreno dodirom na obavijest: prijava za taj oglas ide na vrh i istaknuta je
  const focused = props.focusJob ? rows.find((r) => r.job_id === props.focusJob) : undefined;
  const list = view === 'current' ? current : past;
  const shown = focused && list.includes(focused) ? [focused, ...list.filter((r) => r !== focused)] : list;

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRk((k) => k + 1); setRefreshing(false); }}>
      <PendingRatings refreshKey={props.refreshKey + rk} openId={props.focusRating} />
      <Title>{tr('Moje prijave', 'My applications')}</Title>
      <Chips
        options={[
          { value: 'current', label: `${tr('Aktualne', 'Current')} (${current.length})`, icon: 'compass-outline' },
          { value: 'past', label: `${tr('Prošle', 'Past')} (${past.length})`, icon: 'treasure-chest-outline' },
        ]}
        value={view}
        onChange={setView}
      />
      {loading ? <Empty text={tr('Učitavanje…', 'Loading…')} />
        : shown.length === 0 ? <Empty text={view === 'current' ? tr('Nemate aktualnih prijava ni poslova.', 'You have no current applications or jobs.') : tr('Ovdje će biti prošli poslovi i zatvorene prijave.', 'Past jobs and closed applications will appear here.')} />
        : shown.map((r) => {
            const job = r.jobs;
            const company = one(job?.companies);
            const st = STATUS[r.status];
            return (
              <Card key={r.id} style={r === focused ? { borderColor: C.sky, borderWidth: 2 } : r.status === 'accepted' ? { borderColor: C.green } : {}}>
                {/* vrh kao na oglasu: status prijave + plaća */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', rowGap: 6 }}>
                  <View style={{ marginRight: 8 }}><Badge text={st.text} color={st.color} /></View>
                  {job ? (
                    <View style={{ alignItems: 'flex-end', flexGrow: 1 }}>
                      <Text style={{ color: C.green, fontWeight: '800', fontSize: 18, textAlign: 'right' }}>{formatPay(job.pay_amount, job.pay_unit)}</Text>
                      {job.tips ? <Text style={{ color: C.dim, fontSize: 11 }}>{tr('+ napojnice', '+ tips')}</Text> : null}
                    </View>
                  ) : null}
                </View>
                {job ? (
                  <JobInfo hideSpots myLangs={myLangs} job={{
                    company_id: company?.id ?? job.company_id, company_name: company?.name ?? '', company_logo: company?.logo_path,
                    company_verified: !!company?.verified, company_registry: !!company?.registry_ok,
                    company_rating: company?.rating ?? null, company_rating_count: company?.rating_count ?? 0,
                    title: job.title, vessel: job.vessel ?? '', location_name: job.location_name, start_at: job.start_at, end_at: job.end_at,
                    duration: job.duration ?? '', licence: job.licence ?? '', spots: job.spots ?? 1, filled: job.filled ?? 0,
                    is_vip: !!job.is_vip, job_status: (job.status as any) ?? 'active',
                    vessel_type: job.vessel_type ?? null, vessel_length: job.vessel_length ?? null, vessel_guests: job.vessel_guests ?? null,
                    crew_cabin: job.crew_cabin ?? null, food: job.food ?? null, food_allowance: job.food_allowance ?? null,
                    contract: job.contract, contract_months: job.contract_months, notes: job.notes, lang_req: job.lang_req,
                  }} />
                ) : <Text style={{ color: C.dim, marginTop: 8 }}>{tr('Oglas više nije dostupan.', 'The job is no longer available.')}</Text>}
                {r.status === 'closed' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>
                    {tr('Poslodavac je popunio ili zatvorio oglas prije odluke o vašoj prijavi.', 'The employer filled or closed the job before deciding on your application.')}
                  </Text>
                )}
                {r.status === 'pending' && job && parseTs(job.start_at) <= nowTs && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>{tr('Polazak je prošao bez odgovora poslodavca.', 'The start date passed without a reply from the employer.')}</Text>
                )}
                {r.status === 'cancelled' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>
                    {tr('Prijava je automatski otkazana jer ste u istom terminu prihvaćeni na drugom poslu.', 'The application was cancelled automatically because you were accepted for another job at the same time.')}
                  </Text>
                )}
                {r.status === 'accepted' && (
                  <>
                    <IconText icon="party-popper" iconColor={C.green} color={C.green} size={12} style={{ marginTop: 6 }}>
                      {tr('Poslodavac vas je odabrao. Javite se za dogovor oko ukrcaja:', 'The employer has chosen you. Get in touch to arrange boarding:')}
                    </IconText>
                    <ContactBox applicationId={r.id} label={tr('KONTAKT POSLODAVCA', 'EMPLOYER CONTACT')} />
                    {noticeOpen === r.id ? (
                      <IconText icon="scale-balance" iconColor={C.dim} color={C.dim} size={11} style={{ marginTop: 6 }}>{workerNotice()}</IconText>
                    ) : null}
                    {job && parseTs(job.start_at) > nowTs && parseTs(job.start_at) - nowTs <= QUIT_LIMIT_MS ? (
                      <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
                        {tr('Do polaska je manje od 48 h. Ako ne možete doći, javite se poslodavcu telefonom.', 'Less than 48 h until departure. If you cannot come, call the employer.')}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                      <Pressable onPress={() => setNoticeOpen(noticeOpen === r.id ? null : r.id)} hitSlop={10}
                        accessibilityLabel={tr('Pravna napomena', 'Legal notice')} style={{ padding: 6, borderRadius: 999, borderWidth: 1, borderColor: noticeOpen === r.id ? C.muted : C.border }}>
                        <Icon name="scale-balance" size={18} color={noticeOpen === r.id ? C.text : C.muted} />
                      </Pressable>
                      {job && parseTs(job.start_at) - nowTs > QUIT_LIMIT_MS ? (
                        <Btn title={tr('Odustani od posla', 'Withdraw from job')} small variant="ghost" onPress={() => quit(r)} />
                      ) : null}
                    </View>
                  </>
                )}
                {r.status === 'quit' && (
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>{tr('Odustali ste od ovog posla nakon što ste bili prihvaćeni.', 'You withdrew from this job after being accepted.')}</Text>
                )}
                {r.status === 'pending' && view === 'current' && (
                  <Btn title={tr('Povuci prijavu', 'Withdraw application')} small variant="ghost" onPress={() => withdraw(r.id)} style={{ marginTop: 8, alignSelf: 'flex-end' }} />
                )}
              </Card>
            );
          })}
    </Screen>
  );
}
