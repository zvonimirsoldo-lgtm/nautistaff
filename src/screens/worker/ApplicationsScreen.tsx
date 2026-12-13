import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Badge, Btn, Card, Chips, Empty, Screen, Title } from '../../components';
import { C } from '../../theme';
import { errorText, formatPay, jobPeriodText, one, parseTs } from '../../utils';
import ContactBox from '../../contact';
import { WORKER_NOTICE } from '../../legal';
import { Icon, IconText } from '../../icons';
import { CompanyLogoButton } from '../../profileView';
import { PendingRatings } from '../../ratings';

type Co = { id: string; name: string; logo_path?: string | null };
type Row = {
  id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'cancelled' | 'closed' | 'quit';
  created_at: string;
  jobs: {
    title: string; location_name: string; start_at: string; end_at: string; pay_amount: number; pay_unit: string; contract?: string | null; contract_months?: number | null;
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
      .select('id, status, created_at, jobs(title, location_name, start_at, end_at, pay_amount, pay_unit, contract, contract_months, companies(id, name, logo_path))')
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
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <CompanyLogoButton companyId={company?.id} logo={company?.logo_path} name={company?.name} size={44} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', rowGap: 4 }}>
                      <Text style={{ color: C.text, fontWeight: '800', flexShrink: 1, marginRight: 8 }}>{job?.title ?? 'Oglas'}</Text>
                      <Badge text={st.text} color={st.color} />
                    </View>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>
                      {company?.name} · {job?.location_name}
                    </Text>
                  </View>
                </View>
                {job ? <IconText icon="calendar-month-outline" size={12} style={{ marginTop: 2 }}>{jobPeriodText(job)} · {formatPay(job.pay_amount, job.pay_unit)}</IconText> : null}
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
