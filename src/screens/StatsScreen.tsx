import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '../ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../supabase';
import { Btn } from '../components';
import { C } from '../theme';
import { errorText } from '../utils';
import { IconText } from '../icons';

type Day = { day: string; users: number; jobs: number; applications: number };
type Stats = {
  generated_at: string;
  users: { total: number; workers: number; employers: number; new_7d: number; active_1d: number; active_7d: number; active_30d: number };
  push_devices: number;
  versions: { version: string; users: number }[];
  jobs: { total: number; last_7d: number; last_30d: number; active_now: number };
  applications_30d: number;
  accepted_30d: number;
  fill_rate_30d: number | null;
  median_first_application_min: number | null;
  daily: Day[];
};

function minutesText(m: number | null): string {
  if (m == null) return '–';
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 6) / 10;
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
}

// Statistika aplikacije - vide je samo administrator i korisnici s pravom "statistika"
export default function StatsModal(props: { visible: boolean; onClose: () => void }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('app_stats');
    if (e) setError(errorText(e));
    else { setStats(data as Stats); setError(null); }
  }, []);

  useEffect(() => { if (props.visible) load(); }, [props.visible, load]);

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <IconText icon="chart-bar" color={C.text} size={17} bold style={{ flex: 1 }}>Statistika</IconText>
          <Btn title="Zatvori" small variant="ghost" onPress={props.onClose} />
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={Platform.OS === 'web' ? undefined : <RefreshControl refreshing={refreshing} tintColor={C.sky} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        >
          {error ? <Text style={{ color: C.red }}>{error}</Text>
            : !stats ? <ActivityIndicator color={C.sky} style={{ marginTop: 40 }} />
            : (
              <>
                <Text style={{ color: C.dim, fontSize: 11, marginBottom: 12 }}>
                  Stanje: {new Date(stats.generated_at).toLocaleString('hr-HR')} · povucite prema dolje za osvježavanje
                </Text>

                <Heading>Korisnici</Heading>
                <Grid>
                  <Tile label="Ukupno" value={stats.users.total} sub={`${stats.users.workers} posada · ${stats.users.employers} poslodavaca`} />
                  <Tile label="Novi (7 dana)" value={stats.users.new_7d} />
                  <Tile label="Aktivni danas" value={stats.users.active_1d} color={C.green} />
                  <Tile label="Aktivni (7 / 30 dana)" value={`${stats.users.active_7d} / ${stats.users.active_30d}`} />
                  <Tile label="Uređaji s obavijestima" value={stats.push_devices} sub="najbliže broju instalacija" />
                </Grid>

                <Heading>Oglasi i zapošljavanje (zadnjih 30 dana)</Heading>
                <Grid>
                  <Tile label="Aktivni oglasi sada" value={stats.jobs.active_now} color={C.green} />
                  <Tile label="Objavljeni (7 / 30 dana)" value={`${stats.jobs.last_7d} / ${stats.jobs.last_30d}`} sub={`ukupno ${stats.jobs.total}`} />
                  <Tile label="Prijave" value={stats.applications_30d} />
                  <Tile label="Prihvaćeni" value={stats.accepted_30d} />
                  <Tile label="Popunjeni oglasi" value={stats.fill_rate_30d == null ? '–' : `${stats.fill_rate_30d} %`} sub="od završenih oglasa" />
                  <Tile label="Do prve prijave" value={minutesText(stats.median_first_application_min)} sub="medijan od objave" color={C.amberLight} />
                </Grid>

                <Heading>Zadnjih 14 dana</Heading>
                <Bars title="Novi korisnici" days={stats.daily} pick={(d) => d.users} color={C.sky} />
                <Bars title="Novi oglasi" days={stats.daily} pick={(d) => d.jobs} color={C.amber} />
                <Bars title="Prijave na oglase" days={stats.daily} pick={(d) => d.applications} color={C.green} />

                <Heading>Verzije aplikacije (korisnici zadnjih 30 dana)</Heading>
                {stats.versions.length === 0
                  ? <Text style={{ color: C.dim }}>Još nema podataka. Bilježi se od ove verzije nadalje.</Text>
                  : stats.versions.map((v) => (
                      <View key={v.version} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.border }}>
                        <Text style={{ color: C.text, fontSize: 12, flex: 1, marginRight: 8 }}>{v.version}</Text>
                        <Text style={{ color: C.sky, fontWeight: '800' }}>{v.users}</Text>
                      </View>
                    ))}
              </>
            )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Heading(props: { children: React.ReactNode }) {
  return <Text style={{ color: C.text, fontWeight: '900', fontSize: 14, marginTop: 14, marginBottom: 8 }}>{props.children}</Text>;
}

function Grid(props: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>{props.children}</View>;
}

function Tile(props: { label: string; value: number | string; sub?: string; color?: string }) {
  return (
    <View style={{ width: '50%', padding: 4 }}>
      <View style={{ backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 14, padding: 10, minHeight: 78 }}>
        <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700' }}>{props.label}</Text>
        <Text style={{ color: props.color ?? C.text, fontSize: 22, fontWeight: '900', marginTop: 2 }}>{props.value}</Text>
        {props.sub ? <Text style={{ color: C.dim, fontSize: 10 }}>{props.sub}</Text> : null}
      </View>
    </View>
  );
}

// Jednostavan stupčasti graf po danima
function Bars(props: { title: string; days: Day[]; pick: (d: Day) => number; color: string }) {
  const values = props.days.map(props.pick);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const H = 70;
  return (
    <View style={{ backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 14, padding: 10, marginBottom: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>{props.title}</Text>
        <Text style={{ color: C.text, fontSize: 12, fontWeight: '800' }}>ukupno {total}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: H + 14 }}>
        {props.days.map((d, i) => {
          const v = values[i];
          const h = v === 0 ? 2 : Math.max(4, (v / max) * H);
          return (
            <View key={d.day} style={{ flex: 1, alignItems: 'center' }}>
              {v > 0 ? <Text style={{ color: C.dim, fontSize: 9 }}>{v}</Text> : null}
              <View style={{ width: '70%', height: h, backgroundColor: v === 0 ? C.border : props.color, borderRadius: 3 }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: C.dim, fontSize: 9 }}>{shortDay(props.days[0]?.day)}</Text>
        <Text style={{ color: C.dim, fontSize: 9 }}>danas</Text>
      </View>
    </View>
  );
}

function shortDay(iso?: string) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}.`;
}
