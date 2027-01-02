import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardPad } from '../../keyboard';
import { Avatar } from '../../avatar';
import { Text, TextInput } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, useToast, s } from '../../components';
import { C } from '../../theme';
import { Icon, IconName } from '../../icons';
import { errorText } from '../../utils';
import { Stars } from '../../ratings';
import { translateToEn } from '../../translate';

// ADMIN: upravljanje korisnicima. Na PC-u (web) tablica + ploča s detaljima,
// na mobitelu kartice + detalji preko cijelog ekrana.

export type AdminUser = {
  id: string; email: string; full_name: string; role: 'worker' | 'employer' | 'admin';
  created_at: string; last_sign_in_at: string | null; email_confirmed: boolean; blocked: boolean;
  company_id: string | null; company_name: string | null; company_oib: string | null; company_base: string | null;
  company_verified: boolean; registry_ok: boolean; worker_verified: boolean; quit_count: number;
  vessels: number; jobs_active: number; jobs_total: number; applications: number;
  certificates: number; certs_pending: number; reports_against: number;
  last_seen_at?: string | null; app_version?: string | null;
  avatar_path?: string | null; logo_path?: string | null; rating?: number | null; rating_count?: number | null;
};

type Filter = 'all' | 'worker' | 'employer' | 'pending' | 'nocompany' | 'unconfirmed' | 'blocked';
const FILTERS: { id: Filter; label: string; icon?: IconName; warn?: boolean }[] = [
  { id: 'all', label: 'Svi' },
  { id: 'worker', label: 'Posada', icon: 'anchor' },
  { id: 'employer', label: 'Poslodavci', icon: 'ship-wheel' },
  { id: 'pending', label: 'Tvrtka čeka verifikaciju' },
  { id: 'nocompany', label: 'Bez tvrtke', icon: 'alert-outline', warn: true },
  { id: 'unconfirmed', label: 'Email nepotvrđen', icon: 'email-alert-outline', warn: true },
  { id: 'blocked', label: 'Blokirani', icon: 'cancel' },
];

const noCompany = (u: AdminUser) => u.role === 'employer' && !u.company_id;
const pendingCompany = (u: AdminUser) => u.role === 'employer' && !!u.company_id && !u.company_verified;
const suspicious = (u: AdminUser) => !u.email_confirmed || noCompany(u);

function match(u: AdminUser, f: Filter): boolean {
  switch (f) {
    case 'worker': return u.role === 'worker';
    case 'employer': return u.role === 'employer';
    case 'pending': return pendingCompany(u);
    case 'nocompany': return noCompany(u);
    case 'unconfirmed': return !u.email_confirmed;
    case 'blocked': return u.blocked;
    default: return true;
  }
}

function day(iso: string | null): string {
  if (!iso) return 'nikad';
  const d = new Date(iso);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diff === 0) return 'danas';
  if (diff === 1) return 'jučer';
  return d.toLocaleDateString('hr-HR', { day: '2-digit', month: '2-digit', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

// zadnje korištenje aplikacije (bilježi se pri otvaranju, najviše svakih 30 min);
// ako ga nema (stari računi), uzima se zadnja prijava
const lastActive = (u: AdminUser) => u.last_seen_at ?? u.last_sign_in_at;

// "prije 12 min", "danas 14:32", "jučer 09:10", "10.12. 18:05"
function when(iso: string | null | undefined): string {
  if (!iso) return 'nikad';
  const d = new Date(iso);
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'upravo sada';
  if (mins < 60) return `prije ${mins} min`;
  const hm = d.toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' });
  const dd = day(iso);
  return `${dd} ${hm}`;
}

// ---------- male oznake ----------
function Pill(props: { text: string; color: string; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: props.color, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }}>
      {props.icon ? <Icon name={props.icon} size={12} color={props.color} style={{ marginRight: 4 }} /> : null}
      <Text style={{ color: props.color, fontSize: 11, fontWeight: '700' }}>{props.text}</Text>
    </View>
  );
}
const Helm = () => <Image source={require('../../../assets/helm.png')} style={{ width: 15, height: 15, marginLeft: 5 }} />;

function RolePill({ u }: { u: AdminUser }) {
  if (u.role === 'worker') return <Pill text="Posada" color={C.sky} icon="anchor" />;
  if (u.role === 'employer') return <Pill text="Poslodavac" color={C.amberLight} icon="ship-wheel" />;
  return <Pill text="Admin" color={C.green} icon="shield-check-outline" />;
}
function StatusPill({ u }: { u: AdminUser }) {
  if (u.blocked) return <Pill text="blokiran" color={C.red} icon="cancel" />;
  if (!u.email_confirmed) return <Pill text="email nepotvrđen" color={C.orange} icon="email-alert-outline" />;
  return <Pill text="aktivan" color={C.green} icon="check" />;
}
function CompanyCell({ u }: { u: AdminUser }) {
  if (u.role === 'employer') {
    if (!u.company_id) return <Pill text="bez tvrtke" color={C.orange} icon="alert-outline" />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <Text style={{ color: C.text, fontSize: 13 }} numberOfLines={1}>{u.company_name}</Text>
        {u.company_verified ? <Helm /> : <Pill text="čeka" color={C.orange} />}
      </View>
    );
  }
  if (u.role === 'worker' && u.worker_verified) {
    return <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: C.muted, fontSize: 12 }}>verificirana posada</Text><Helm /></View>;
  }
  return <Text style={{ color: C.dim }}>—</Text>;
}

function IconBtn(props: { icon: IconName; color: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      hitSlop={4}
      style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', marginLeft: 6, opacity: props.disabled ? 0.3 : pressed ? 0.6 : 1 })}
    >
      <Icon name={props.icon} size={17} color={props.color} />
    </Pressable>
  );
}

// =====================================================================
export default function UsersScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const toast = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selId, setSelId] = useState<string | null>(null);
  const [action, setAction] = useState<{ kind: 'block' | 'delete'; user: AdminUser } | null>(null);
  const [noticeFor, setNoticeFor] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_list_users');
    setLoading(false);
    if (error) return Alert.alert('Greška', errorText(error));
    setUsers((data ?? []) as AdminUser[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return users.filter((u) => match(u, filter) && (!t ||
      [u.email, u.full_name, u.company_name, u.company_oib].some((v) => (v ?? '').toLowerCase().includes(t))));
  }, [users, q, filter]);

  const stats = useMemo(() => ({
    total: users.length,
    workers: users.filter((u) => u.role === 'worker').length,
    employers: users.filter((u) => u.role === 'employer').length,
    review: users.filter((u) => suspicious(u) || pendingCompany(u)).length,
  }), [users]);

  const sel = users.find((u) => u.id === selId) ?? null;

  // ---------- radnje ----------
  async function callFn(body: Record<string, string>): Promise<boolean> {
    const { data, error } = await supabase.functions.invoke('admin-korisnici', { body });
    if (error) { Alert.alert('Greška', errorText(error)); return false; }
    const r = data as { ok: boolean; message: string };
    if (!r?.ok) { Alert.alert('Nije uspjelo', r?.message ?? 'Nepoznata greška.'); return false; }
    toast(r.message);
    return true;
  }

  function unblock(u: AdminUser) {
    Alert.alert('Odblokirati korisnika?', `${u.email} će se ponovno moći prijaviti.`, [
      { text: 'Odustani', style: 'cancel' },
      { text: 'Odblokiraj', onPress: async () => { if (await callFn({ action: 'unblock', user_id: u.id })) load(); } },
    ]);
  }

  async function setVerified(u: AdminUser, v: boolean) {
    if (!u.company_id) return;
    const { error } = await supabase.from('companies').update({ verified: v }).eq('id', u.company_id);
    if (error) return Alert.alert('Greška', errorText(error));
    await supabase.rpc('admin_log', { p_action: v ? 'verify_company' : 'unverify_company', p_target: u.id, p_reason: '' });
    toast(v ? 'Tvrtka verificirana' : 'Verifikacija uklonjena');
    load();
  }

  // neprimjerena fotografija / logo: datoteke se brišu iz spremnika, poveznica iz baze
  function removePhoto(u: AdminUser) {
    Alert.alert('Ukloniti fotografiju?', `${u.full_name || u.email}: fotografija/logo bit će obrisani. Korisnik može učitati novu.`, [
      { text: 'Odustani', style: 'cancel' },
      { text: 'Ukloni', style: 'destructive', onPress: async () => {
        const paths = [u.avatar_path, u.logo_path].filter(Boolean) as string[];
        if (paths.length) await supabase.storage.from('avatars').remove(paths).catch(() => {});
        const { error } = await supabase.rpc('admin_remove_photo', { p_user: u.id, p_reason: 'neprimjerena fotografija' });
        if (error) return Alert.alert('Greška', errorText(error));
        load();
      } },
    ]);
  }

  const onBlockPress = (u: AdminUser) => (u.blocked ? unblock(u) : setAction({ kind: 'block', user: u }));
  const canAct = (u: AdminUser) => u.role !== 'admin';

  // ---------- zaglavlje: brojke, pretraga, filtri ----------
  const header = (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        {[
          { icon: 'account-group-outline' as IconName, label: 'Ukupno korisnika', n: stats.total },
          { icon: 'anchor' as IconName, label: 'Posada', n: stats.workers },
          { icon: 'ship-wheel' as IconName, label: 'Poslodavci', n: stats.employers },
          { icon: 'alert-outline' as IconName, label: 'Za provjeru', n: stats.review },
        ].map((x) => (
          <View key={x.label} style={{ flexGrow: 1, flexBasis: wide ? 0 : '45%', backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 12, padding: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name={x.icon} size={14} color={C.muted} style={{ marginRight: 6 }} />
              <Text style={{ color: C.muted, fontSize: 12 }}>{x.label}</Text>
            </View>
            <Text style={{ color: x.label === 'Za provjeru' && x.n ? C.orange : C.text, fontSize: 24, fontWeight: '700', marginTop: 2 }}>{x.n}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: 10, marginBottom: 14 }}>
        <View style={[s.input, { flexDirection: 'row', alignItems: 'center', width: wide ? 320 : undefined, paddingVertical: 0 }]}>
          <Icon name="magnify" size={18} color={C.dim} style={{ marginRight: 6 }} />
          <TextInput
            value={q} onChangeText={setQ} placeholder="Traži po emailu, imenu, tvrtki ili OIB-u…" placeholderTextColor={C.dim}
            style={{ flex: 1, color: C.text, paddingVertical: 10, fontSize: 14, outlineStyle: 'none' } as object}
            autoCapitalize="none" autoCorrect={false}
          />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={8}><Icon name="close" size={16} color={C.dim} /></Pressable> : null}
        </View>
        <FilterWrap wide={wide}>
          {FILTERS.map((f) => {
            const on = filter === f.id;
            const col = on ? C.sky : f.warn ? C.orange : C.muted;
            return (
              <Pressable key={f.id} onPress={() => setFilter(f.id)}
                style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6,
                  borderColor: on ? C.sky : f.warn ? 'rgba(251,146,60,0.6)' : C.border, backgroundColor: on ? 'rgba(56,189,248,0.08)' : 'transparent' }}>
                {f.icon ? <Icon name={f.icon} size={14} color={col} style={{ marginRight: 5 }} /> : null}
                <Text style={{ color: col, fontSize: 13 }}>{f.label}</Text>
              </Pressable>
            );
          })}
        </FilterWrap>
      </View>
    </View>
  );

  // ---------- redovi ----------
  const COLS = { user: 2.2, role: 1.1, company: 1.9, status: 1.5, reg: 0.9, last: 1.2, act: 1.1 };
  const tableHead = (
    <View style={{ flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
      {[['KORISNIK', COLS.user], ['ULOGA', COLS.role], ['TVRTKA / VERIFIKACIJA', COLS.company], ['STATUS', COLS.status], ['REGISTRIRAN', COLS.reg], ['ZADNJE AKTIVAN', COLS.last], ['RADNJE', COLS.act]].map(([t, f]) => (
        <Text key={t as string} style={{ flex: f as number, color: C.dim, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, paddingRight: 8 }}>{t as string}</Text>
      ))}
    </View>
  );

  const actions = (u: AdminUser) => (
    <View style={{ flexDirection: 'row' }}>
      <IconBtn icon="eye-outline" color={C.muted} onPress={() => setSelId(u.id)} />
      <IconBtn icon={u.blocked ? 'lock-open-variant-outline' : 'cancel'} color={u.blocked ? C.green : C.orange} disabled={!canAct(u)} onPress={() => onBlockPress(u)} />
      <IconBtn icon="trash-can-outline" color={C.red} disabled={!canAct(u)} onPress={() => setAction({ kind: 'delete', user: u })} />
    </View>
  );

  const row = (u: AdminUser) => {
    const on = u.id === selId;
    return (
      <Pressable key={u.id} onPress={() => setSelId(u.id)}
        style={({ hovered }: { hovered?: boolean }) => ({
          flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.cardAlt,
          backgroundColor: on ? 'rgba(56,189,248,0.08)' : suspicious(u) ? 'rgba(251,146,60,0.05)' : hovered ? 'rgba(255,255,255,0.02)' : 'transparent',
        })}>
        <View style={{ flex: COLS.user, paddingRight: 8 }}>
          <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{u.full_name || '—'}</Text>
          <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{u.email}</Text>
        </View>
        <View style={{ flex: COLS.role }}><RolePill u={u} /></View>
        <View style={{ flex: COLS.company, paddingRight: 8 }}><CompanyCell u={u} /></View>
        <View style={{ flex: COLS.status }}><StatusPill u={u} /></View>
        <Text style={{ flex: COLS.reg, color: C.muted, fontSize: 12 }}>{day(u.created_at)}</Text>
        <Text style={{ flex: COLS.last, color: C.muted, fontSize: 12 }}>{when(lastActive(u))}</Text>
        <View style={{ flex: COLS.act }}>{actions(u)}</View>
      </Pressable>
    );
  };

  const card = (u: AdminUser) => (
    <Pressable key={u.id} onPress={() => setSelId(u.id)}
      style={[s.card, suspicious(u) && { borderColor: 'rgba(251,146,60,0.5)' }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{u.full_name || '—'}</Text>
          <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{u.email}</Text>
        </View>
        <RolePill u={u} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
        <StatusPill u={u} />
        {u.role === 'employer' || u.worker_verified ? <CompanyCell u={u} /> : null}
      </View>
      <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>Registriran {day(u.created_at)} · zadnje aktivan {when(lastActive(u))}</Text>
    </Pressable>
  );

  const body = loading && users.length === 0
    ? <Text style={s.empty}>Učitavam…</Text>
    : list.length === 0
      ? <Text style={s.empty}>Nema korisnika za ovaj odabir.</Text>
      : wide ? <View>{tableHead}{list.map(row)}</View> : <View>{list.map(card)}</View>;

  const detail = sel ? (
    <Detail
      u={sel} wide={wide} onClose={() => setSelId(null)}
      onVerify={(v) => setVerified(sel, v)}
      onBlock={() => onBlockPress(sel)}
      onDelete={() => setAction({ kind: 'delete', user: sel })}
      onRemovePhoto={() => removePhoto(sel)}
      onNotice={() => setNoticeFor(sel)}
    />
  ) : null;

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="account-group-outline" size={22} color={C.sky} style={{ marginRight: 8 }} />
            <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>Korisnici</Text>
          </View>
          <Pressable onPress={load} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: C.border }}>
            <Icon name="refresh" size={15} color={C.muted} style={{ marginRight: 4 }} />
            <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12 }}>{loading ? 'Osvježavam…' : 'Osvježi'}</Text>
          </Pressable>
        </View>
        {header}
        {body}
        {!wide ? <Text style={{ color: C.dim, fontSize: 11, textAlign: 'center', marginTop: 10 }}>Za pregledniju tablicu otvorite nautistaff.com na računalu.</Text> : null}
      </ScrollView>
      {wide && detail ? <View style={{ width: 400, borderLeftWidth: 1, borderLeftColor: C.border, backgroundColor: C.card }}>{detail}</View> : null}
      {!wide ? (
        <Modal visible={!!sel} animationType="slide" onRequestClose={() => setSelId(null)}>
          {/* v2.53: detalj na mobitelu ne ide pod traku sa satom ni pod Androidove gumbe */}
          <View style={{ flex: 1, backgroundColor: C.card, paddingTop: insets.top, paddingBottom: insets.bottom }}>{detail}</View>
        </Modal>
      ) : null}
      <NoticeModal user={noticeFor} onClose={() => setNoticeFor(null)} onSent={() => { setNoticeFor(null); toast('Obavijest je poslana'); }} />
      <ActionModal
        action={action}
        onClose={() => setAction(null)}
        onDone={async (reason, confirmEmail) => {
          if (!action) return false;
          const ok = await callFn({ action: action.kind, user_id: action.user.id, reason, confirm_email: confirmEmail });
          if (ok) {
            if (action.kind === 'delete' && selId === action.user.id) setSelId(null);
            setAction(null);
            load();
          }
          return ok;
        }}
      />
    </View>
  );
}

// filtri: na PC-u se prelamaju u više redova, na mobitelu klize vodoravno
function FilterWrap(props: { wide: boolean; children: React.ReactNode }) {
  if (props.wide) return <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{props.children}</View>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 8 }}>{props.children}</ScrollView>;
}

// ---------- detalji korisnika ----------
function Detail(props: { u: AdminUser; wide: boolean; onClose: () => void; onVerify: (v: boolean) => void; onBlock: () => void; onDelete: () => void; onRemovePhoto: () => void; onNotice: () => void }) {
  const { u } = props;
  const Row = ({ k, v, color }: { k: string; v: string | number; color?: string }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.cardAlt }}>
      <Text style={{ color: C.muted, fontSize: 13 }}>{k}</Text>
      <Text style={{ color: color ?? C.text, fontSize: 13, flexShrink: 1, textAlign: 'right', marginLeft: 10 }}>{String(v)}</Text>
    </View>
  );
  const Sec = ({ icon, t }: { icon: IconName; t: string }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18, marginBottom: 6 }}>
      <Icon name={icon} size={14} color={C.dim} style={{ marginRight: 6 }} />
      <Text style={{ color: C.dim, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 }}>{t}</Text>
    </View>
  );
  const act = u.role !== 'admin';
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <Avatar path={u.role === 'employer' ? (u.logo_path ?? u.avatar_path) : u.avatar_path} name={u.full_name} size={56} logo={u.role === 'employer' && !!u.logo_path} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{u.full_name || '(bez imena)'}</Text>
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }} selectable>{u.email}</Text>
        </View>
        <Pressable onPress={props.onClose} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}><RolePill u={u} /><StatusPill u={u} /></View>

      {u.role === 'employer' ? (
        <>
          <Sec icon="bank-outline" t="TVRTKA" />
          {u.company_id ? (
            <>
              <Row k="Naziv" v={u.company_name ?? ''} />
              <Row k="OIB" v={u.company_oib || 'nije upisan'} />
              <Row k="Sudski registar" v={u.registry_ok ? '✓ podudara se' : 'nije potvrđeno'} color={u.registry_ok ? C.green : C.orange} />
              <Row k="Baza" v={u.company_base || '—'} />
              <Row k="Verificirana" v={u.company_verified ? 'da' : 'ne'} color={u.company_verified ? C.amberLight : C.orange} />
            </>
          ) : <Text style={{ color: C.orange, fontSize: 13 }}>Registriran, ali još nije unio podatke o tvrtki.</Text>}
          <Sec icon="chart-bar" t="AKTIVNOST" />
          <Row k="Flota" v={`${u.vessels} plovila`} />
          <Row k="Oglasi (aktivni / ukupno)" v={`${u.jobs_active} / ${u.jobs_total}`} />
        </>
      ) : u.role === 'worker' ? (
        <>
          <Sec icon="chart-bar" t="AKTIVNOST" />
          <Row k="Dokumenti (na provjeri)" v={`${u.certificates} (${u.certs_pending})`} />
          <Row k="Verificirana posada" v={u.worker_verified ? 'da' : 'ne'} color={u.worker_verified ? C.amberLight : undefined} />
          <Row k="Prijave na oglase" v={u.applications} />
          <Row k="Odustajanja od posla" v={u.quit_count} color={u.quit_count ? C.orange : undefined} />
        </>
      ) : null}
      {u.role !== 'admin' ? (
        <Row k="Prosjek (objavljene ocjene)" v={u.rating_count ? `${Number(u.rating ?? 0).toFixed(1).replace('.', ',')} (${u.rating_count})` : 'još nema'} />
      ) : null}
      {u.role !== 'admin' ? <AdminRatings userId={u.id} /> : null}
      <Row k="Prijave protiv korisnika" v={u.reports_against} color={u.reports_against ? C.red : undefined} />
      <Row k="Email potvrđen" v={u.email_confirmed ? 'da' : 'ne'} color={u.email_confirmed ? undefined : C.orange} />
      <Row k="Registriran" v={new Date(u.created_at).toLocaleString('hr-HR')} />
      <Row k="Zadnje aktivan" v={lastActive(u) ? `${when(lastActive(u))} (${new Date(lastActive(u)!).toLocaleString('hr-HR')})` : 'nikad'} />
      {u.app_version ? <Row k="Verzija aplikacije" v={u.app_version} /> : null}
      <Row k="Zadnja prijava (lozinkom)" v={u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString('hr-HR') : 'nikad'} />

      {act ? (
        <View style={{ gap: 9, marginTop: 22 }}>
          <OutlineBtn title="Pošalji obavijest korisniku" icon="bell-ring-outline" color={C.sky} onPress={props.onNotice} />
          {u.role === 'employer' && u.company_id ? (
            u.company_verified
              ? <Btn title="Ukloni verifikaciju tvrtke" variant="ghost" onPress={() => props.onVerify(false)} />
              : <Btn title="Verificiraj tvrtku" icon="ship-wheel" onPress={() => props.onVerify(true)} />
          ) : null}
          {u.blocked
            ? <Btn title="Odblokiraj" icon="lock-open-variant-outline" variant="green" onPress={props.onBlock} />
            : <OutlineBtn title="Blokiraj (može se poništiti)" icon="cancel" color={C.orange} onPress={props.onBlock} />}
          {u.avatar_path || u.logo_path ? (
            <OutlineBtn title={u.role === 'employer' ? 'Ukloni logo / fotografiju' : 'Ukloni fotografiju'} icon="image-remove" color={C.orange} onPress={props.onRemovePhoto} />
          ) : null}
          <OutlineBtn title="Obriši korisnika trajno" icon="trash-can-outline" color={C.red} onPress={props.onDelete} />
        </View>
      ) : <Text style={{ color: C.dim, fontSize: 12, marginTop: 20 }}>Administratorski račun se ovdje ne može blokirati ni brisati.</Text>}
    </ScrollView>
  );
}

// ---------- ocjene korisnika (admin vidi sve: i neobjavljene i sakrivene) ----------
type AdminRating = {
  id: string; received: boolean; direction: string; stars: number; tags: string[]; comment: string;
  created_at: string; revealed_at: string | null; reveal_at: string; hidden: boolean; other_name: string; job_title: string | null;
};
function AdminRatings(props: { userId: string }) {
  const [rows, setRows] = useState<AdminRating[] | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_user_ratings', { p_user: props.userId });
    if (error) { setErr(errorText(error)); setRows([]); } else { setErr(''); setRows((data ?? []) as AdminRating[]); }
  }, [props.userId]);
  useEffect(() => { setRows(null); setTab('in'); load(); }, [load]);

  async function setHidden(r: AdminRating, hidden: boolean) {
    setBusy(r.id);
    const { error } = await supabase.rpc('admin_set_rating_hidden', { p_rating: r.id, p_hidden: hidden, p_reason: 'iz pregleda korisnika' });
    setBusy(null);
    if (error) return Alert.alert('Greška', errorText(error));
    toast(hidden ? 'Ocjena je sakrivena' : 'Ocjena je vraćena');
    load();
  }

  const d = (iso: string) => new Date(iso).toLocaleDateString('hr-HR');
  const received = (rows ?? []).filter((r) => r.received);
  const given = (rows ?? []).filter((r) => !r.received);
  const shown = tab === 'in' ? received : given;
  const TabBtn = ({ id, label }: { id: 'in' | 'out'; label: string }) => (
    <Pressable onPress={() => setTab(id)} style={{ flex: 1, paddingVertical: 6, borderRadius: 8, alignItems: 'center', backgroundColor: tab === id ? C.cardAlt : 'transparent', borderWidth: 1, borderColor: tab === id ? C.muted : C.border }}>
      <Text style={{ color: tab === id ? C.text : C.muted, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginTop: 14, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Icon name="star-outline" size={14} color={C.dim} style={{ marginRight: 6 }} />
        <Text style={{ color: C.dim, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 }}>OCJENE</Text>
      </View>
      {rows === null ? <Text style={{ color: C.dim, fontSize: 12 }}>Učitavanje…</Text>
        : err ? <Text style={{ color: C.orange, fontSize: 12 }}>Ocjene nisu dostupne (pokrenite SQL nadogradnju 17). {err}</Text>
        : (
          <>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
              <TabBtn id="in" label={`Primljene (${received.length})`} />
              <TabBtn id="out" label={`Dane (${given.length})`} />
            </View>
            {shown.length === 0 ? <Text style={{ color: C.dim, fontSize: 12 }}>{tab === 'in' ? 'Korisnik još nije ocijenjen.' : 'Korisnik još nikoga nije ocijenio.'}</Text> : null}
            {shown.map((r) => {
              const status = r.hidden ? { t: 'Sakrivena', c: C.red, i: 'eye-off-outline' as IconName }
                : r.revealed_at ? { t: 'Objavljena', c: C.green, i: 'eye-outline' as IconName }
                : { t: `Čeka objavu (najkasnije ${d(r.reveal_at)})`, c: C.amberLight, i: 'timer-sand' as IconName };
              return (
                <View key={r.id} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, marginTop: 6, opacity: r.hidden ? 0.75 : 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: C.text, fontWeight: '700', fontSize: 13, flex: 1 }} numberOfLines={1}>
                      {tab === 'in' ? 'od: ' : 'za: '}{r.other_name}
                    </Text>
                    <Stars value={r.stars} size={13} />
                  </View>
                  <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }} numberOfLines={1}>{[r.job_title, d(r.created_at)].filter(Boolean).join(' · ')}</Text>
                  {r.comment ? <Text style={{ color: C.text, fontSize: 13, marginTop: 4 }}>„{r.comment}”</Text> : null}
                  {r.tags?.length ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{r.tags.join(' · ')}</Text> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                      <Icon name={status.i} size={13} color={status.c} style={{ marginRight: 4 }} />
                      <Text style={{ color: status.c, fontSize: 11, fontWeight: '700', flexShrink: 1 }}>{status.t}</Text>
                    </View>
                    <Pressable onPress={() => setHidden(r, !r.hidden)} disabled={busy === r.id} hitSlop={6}
                      style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: r.hidden ? C.green : C.red, opacity: busy === r.id ? 0.5 : 1 }}>
                      <Text style={{ color: r.hidden ? C.green : C.red, fontSize: 11, fontWeight: '700' }}>{r.hidden ? 'Vrati' : 'Sakrij'}</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </>
        )}
    </View>
  );
}

function OutlineBtn(props: { title: string; icon: IconName; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={props.onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: props.color, borderRadius: 14, paddingVertical: 11, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={props.icon} size={18} color={props.color} style={{ marginRight: 6 }} />
      <Text style={{ color: props.color, fontWeight: '800', fontSize: 14 }}>{props.title}</Text>
    </Pressable>
  );
}

// ---------- prozor za blokiranje / brisanje ----------
function ActionModal(props: {
  action: { kind: 'block' | 'delete'; user: AdminUser } | null;
  onClose: () => void;
  onDone: (reason: string, confirmEmail: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const a = props.action;
  useEffect(() => { setReason(''); setConfirm(''); setBusy(false); }, [a?.user.id, a?.kind]);
  if (!a) return null;
  const del = a.kind === 'delete';
  const col = del ? C.red : C.orange;
  const emailOk = !del || confirm.trim().toLowerCase() === a.user.email.toLowerCase();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardPad style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <View style={{ width: '100%', maxWidth: 480, backgroundColor: C.card, borderWidth: 1, borderColor: del ? 'rgba(248,113,113,0.5)' : 'rgba(251,146,60,0.5)', borderRadius: 16, padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name={del ? 'trash-can-outline' : 'cancel'} size={22} color={col} style={{ marginRight: 8 }} />
              <Text style={{ color: col, fontSize: 18, fontWeight: '700' }}>{del ? 'Trajno brisanje korisnika' : 'Blokiranje korisnika'}</Text>
            </View>
            <Text style={{ color: C.text, fontWeight: '700', marginTop: 10 }}>{a.user.email}</Text>
            {del ? (
              <>
                <Text style={{ color: C.textSoft, fontSize: 14, lineHeight: 21, marginTop: 8 }}>
                  Brišu se račun, profil, tvrtka, flota, oglasi, prijave i <Text style={{ fontWeight: '700' }}>sve učitane datoteke</Text> (dokumenti, CV). Ovo se <Text style={{ fontWeight: '700' }}>ne može poništiti</Text>.
                </Text>
                {!a.user.blocked ? (
                  <View style={{ backgroundColor: C.cardAlt, borderRadius: 10, padding: 10, marginTop: 10 }}>
                    <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>
                      Ako niste sigurni, odaberite <Text style={{ color: C.orange, fontWeight: '700' }}>Blokiraj</Text>: korisnik se ne može prijaviti, a podaci ostaju.
                    </Text>
                  </View>
                ) : null}
                <Text style={[s.label, { marginTop: 14 }]}>Za potvrdu upišite email korisnika</Text>
                <TextInput value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
                  placeholder="upišite točan email" placeholderTextColor={C.dim}
                  style={[s.input, { borderColor: confirm && !emailOk ? C.red : emailOk ? C.green : C.border }]} />
              </>
            ) : (
              <Text style={{ color: C.textSoft, fontSize: 14, lineHeight: 21, marginTop: 8 }}>
                Korisnik se više neće moći prijaviti. Njegovi aktivni oglasi se zatvaraju, a prijave na čekanju povlače. Podaci ostaju i blokada se može poništiti.
              </Text>
            )}
            <Text style={[s.label, { marginTop: 12 }]}>Razlog (ostaje u zapisniku)</Text>
            <TextInput value={reason} onChangeText={setReason} maxLength={300} placeholder={del ? 'npr. bot, zahtjev korisnika…' : 'npr. lažni oglasi, prijave korisnika…'}
              placeholderTextColor={C.dim} style={s.input} />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <Btn title="Odustani" variant="ghost" onPress={props.onClose} style={{ flex: 1 }} />
              <Btn
                title={del ? 'Obriši trajno' : 'Blokiraj'} icon={del ? 'trash-can-outline' : 'cancel'} variant="danger"
                loading={busy} disabled={!emailOk || !reason.trim()} style={{ flex: 1 }}
                onPress={async () => { setBusy(true); const ok = await props.onDone(reason.trim(), confirm.trim()); if (!ok) setBusy(false); }}
              />
            </View>
          </View>
        </View>
      </KeyboardPad>
    </Modal>
  );
}

// ADMIN -> OBAVIJEST POJEDINOM KORISNIKU (v2.49): push na mobitel + zvonce u aplikaciji
// v2.53: uz hrvatski i engleski prijevod (DeepL) – admin ga vidi i može ispraviti prije slanja
function NoticeModal(props: { user: AdminUser | null; onClose: () => void; onSent: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [trFrom, setTrFrom] = useState('');       // hrvatski tekst iz kojeg je napravljen prijevod
  const [busy, setBusy] = useState(false);
  const [trBusy, setTrBusy] = useState(false);
  const u = props.user;
  useEffect(() => { setTitle(''); setBody(''); setTitleEn(''); setBodyEn(''); setTrFrom(''); setBusy(false); }, [u?.id]);
  if (!u) return null;
  const hrKey = `${title.trim()}\n${body.trim()}`;
  const stale = !!trFrom && trFrom !== hrKey;        // hrvatski je mijenjan nakon prijevoda
  async function translate(): Promise<boolean> {
    setTrBusy(true);
    try {
      const [t, b] = await translateToEn([title, body]);
      setTitleEn(t.slice(0, 80)); setBodyEn(b.slice(0, 500)); setTrFrom(hrKey);
      return true;
    } catch (e) {
      Alert.alert('Prijevod nije uspio', `${errorText(e)}\n\nMožete sami upisati engleski tekst ili poslati samo hrvatski.`);
      setTrFrom(hrKey);
      return false;
    } finally { setTrBusy(false); }
  }
  async function send() {
    // prvi klik: napravi engleski prijevod i pokaži ga; drugi klik šalje
    if (!trFrom) { await translate(); return; }
    setBusy(true);
    const { error } = await supabase.rpc('admin_send_notice', {
      p_user: u!.id, p_title: title.trim(), p_body: body.trim(),
      p_title_en: titleEn.trim() || null, p_body_en: bodyEn.trim() || null,
    });
    setBusy(false);
    if (error) return Alert.alert('Obavijest nije poslana', errorText(error));
    props.onSent();
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardPad style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <View style={{ width: '100%', maxWidth: 480, maxHeight: '92%', backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 16 }}>
            <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="bell-ring-outline" size={22} color={C.sky} style={{ marginRight: 8 }} />
              <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>Obavijest korisniku</Text>
            </View>
            <Text style={{ color: C.muted, marginTop: 6 }}>{u.full_name || u.email}</Text>
            <Text style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>Stiže kao push obavijest na mobitel i ostaje u zvoncu u aplikaciji. Korisnik ne može odgovoriti na nju – za odgovor neka piše na e-mail. Korisnici s engleskim jezikom dobivaju engleski prijevod.</Text>
            <Text style={[s.label, { marginTop: 14 }]}>Naslov</Text>
            <TextInput value={title} onChangeText={setTitle} maxLength={80} placeholder="npr. Dopunite profil" placeholderTextColor={C.dim} style={s.input} />
            <Text style={[s.label, { marginTop: 10 }]}>Poruka</Text>
            <TextInput value={body} onChangeText={setBody} maxLength={500} multiline placeholder="npr. Molimo učitajte valjanu licencu kako bismo mogli verificirati vaš profil."
              placeholderTextColor={C.dim} style={[s.input, { minHeight: 110, textAlignVertical: 'top' }]} />
            <Text style={{ color: C.dim, fontSize: 11, textAlign: 'right' }}>{body.length}/500</Text>
            {trFrom ? (
              <View style={{ marginTop: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="translate" size={16} color={C.sky} style={{ marginRight: 6 }} />
                  <Text style={{ color: C.text, fontWeight: '700', flex: 1 }}>Engleski (provjerite prije slanja)</Text>
                  <Pressable onPress={translate} hitSlop={8} disabled={trBusy}>
                    <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }}>{trBusy ? 'Prevodim…' : 'Prevedi ponovno'}</Text>
                  </Pressable>
                </View>
                {stale ? <Text style={{ color: C.amberLight, fontSize: 12, marginTop: 4 }}>Hrvatski tekst je promijenjen nakon prijevoda – kliknite „Prevedi ponovno”.</Text> : null}
                <Text style={[s.label, { marginTop: 8 }]}>Title</Text>
                <TextInput value={titleEn} onChangeText={setTitleEn} maxLength={80} placeholderTextColor={C.dim} style={s.input} />
                <Text style={[s.label, { marginTop: 10 }]}>Message</Text>
                <TextInput value={bodyEn} onChangeText={setBodyEn} maxLength={500} multiline placeholderTextColor={C.dim} style={[s.input, { minHeight: 90, textAlignVertical: 'top' }]} />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Btn title="Odustani" variant="ghost" onPress={props.onClose} style={{ flex: 1 }} />
              <Btn title={trFrom ? 'Pošalji' : 'Dalje'} icon={trFrom ? 'send' : 'translate'} loading={busy || trBusy}
                disabled={title.trim().length < 2 || body.trim().length < 2} onPress={send} style={{ flex: 1 }} />
            </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardPad>
    </Modal>
  );
}
