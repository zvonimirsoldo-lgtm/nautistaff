// ZVONCE I POPIS OBAVIJESTI (v2.43)
// - svaka push obavijest se sprema u bazu (tablica notifications, 60 dana)
// - zvonce gore desno: broj nepročitanih, dodir otvara popis
// - na vrhu popisa: moje ocjene koje čekaju objavu
// - dodir na obavijest otvara stavku (isto kao dodir na push obavijest)
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './ui';
import { C } from './theme';
import { Icon, IconName } from './icons';
import { supabase } from './supabase';
import { getLang, tr } from './i18n';
import { Avatar } from './avatar';
import { Stars, GivenRating } from './ratings';
import { openNotificationTarget, PushData } from './push';

type Notif = { id: string; title: string; body: string; title_en?: string | null; body_en?: string | null; data: PushData | null; created_at: string; read_at: string | null };

// zajedničko osvježavanje (zvonce + popis)
const refreshers = new Set<() => void>();
const refreshAll = () => refreshers.forEach((f) => f());

function useUnread(userId: string) {
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    const { count, error } = await supabase.from('notifications')
      .select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null);
    setN(error ? 0 : (count ?? 0));   // bez SQL nadogradnje 18: 0
  }, [userId]);
  useEffect(() => {
    load();
    refreshers.add(load);
    const channel = supabase
      .channel(`notif-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => refreshAll())
      .subscribe();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => { refreshers.delete(load); supabase.removeChannel(channel); sub.remove(); };
  }, [load, userId]);
  return n;
}

const ICON: Record<string, { icon: IconName; color: string }> = {
  job: { icon: 'lighthouse', get color() { return C.sky; } },
  reopened: { icon: 'refresh', get color() { return C.sky; } },
  accepted: { icon: 'check-circle-outline', get color() { return C.green; } },
  rejected: { icon: 'close-circle-outline', get color() { return C.dim; } },
  closed: { icon: 'anchor', get color() { return C.dim; } },
  application: { icon: 'account-plus-outline', get color() { return C.sky; } },
  quit: { icon: 'account-minus-outline', get color() { return C.orange; } },
  rating: { icon: 'star-outline', get color() { return C.amberLight; } },
  doc_expired: { icon: 'certificate-outline', get color() { return C.red; } },
  doc_expiring: { icon: 'certificate-outline', get color() { return C.amberLight; } },
  job_removed: { icon: 'briefcase-remove-outline', get color() { return C.red; } },
  job_edited: { icon: 'pencil-outline', get color() { return C.amberLight; } },
  admin_notice: { icon: 'shield-account-outline', get color() { return C.sky; } },
};

const pad = (x: number) => String(x).padStart(2, '0');
function when(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 60 * 1000) return tr('upravo', 'just now');
  if (diff < 60 * 60 * 1000) { const m = Math.floor(diff / 60000); return tr(`prije ${m} min`, `${m} min ago`); }
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (d >= today) return tr(`danas ${hm}`, `today ${hm}`);
  if (d.getTime() >= today.getTime() - 86400000) return tr(`jučer ${hm}`, `yesterday ${hm}`);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}
// "05.01." (bez godine ako je ove godine)
function shortDate(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}.` : '';
  return getLang() === 'en' ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: y ? 'numeric' : undefined }) : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${y}`;
}

// ---------------- ZVONCE (zaglavlje) ----------------
export function NotificationsBell(props: { userId: string }) {
  const unread = useUnread(props.userId);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityLabel={tr('Obavijesti', 'Notifications')}
        style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: open ? C.muted : C.border, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
        <Icon name={unread ? 'bell-ring-outline' : 'bell-outline'} size={19} color={unread ? C.text : C.muted} />
        {unread ? (
          <View style={{ position: 'absolute', top: -5, right: -6, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: '#02142b', fontSize: 11, fontWeight: '800' }}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        ) : null}
      </Pressable>
      {open ? <NotificationsModal userId={props.userId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

// ---------------- POPIS OBAVIJESTI ----------------
function NotificationsModal(props: { userId: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<Notif[] | null>(null);
  const [given, setGiven] = useState<GivenRating[]>([]);
  const [givenOpen, setGivenOpen] = useState(false);
  const web = Platform.OS === 'web';

  const load = useCallback(async () => {
    const q = (cols: string) => supabase.from('notifications').select(cols)
      .eq('user_id', props.userId).order('created_at', { ascending: false }).limit(100);
    let [n, g] = await Promise.all([q('id, title, body, title_en, body_en, data, created_at, read_at'), supabase.rpc('my_given_ratings')]);
    if (n.error) n = await q('id, title, body, data, created_at, read_at');   // bez SQL nadogradnje 27
    setRows(n.error ? [] : ((n.data ?? []) as Notif[]));
    setGiven(g.error ? [] : ((g.data ?? []) as GivenRating[]));
  }, [props.userId]);
  useEffect(() => { load(); refreshers.add(load); return () => { refreshers.delete(load); }; }, [load]);

  async function markAll() {
    await supabase.rpc('mark_notifications_read', { p_ids: null });
    refreshAll();
  }
  async function openOne(n: Notif) {
    if (!n.read_at) { supabase.rpc('mark_notifications_read', { p_ids: [n.id] }).then(() => refreshAll()); }
    if (n.data?.type === 'admin_notice') return;   // poruka administratora: samo se pročita, popis ostaje otvoren
    props.onClose();
    if (n.data?.type) setTimeout(() => openNotificationTarget(n.data as PushData), 50);
  }

  const unread = (rows ?? []).filter((r) => !r.read_at).length;
  // zvonce prikazuje tekst na trenutnom jeziku aplikacije (ako je spremljen i engleski)
  const en = getLang() === 'en';

  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <Icon name="bell-outline" size={20} color={C.sky} style={{ marginRight: 8 }} />
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, flex: 1 }}>{tr('Obavijesti', 'Notifications')}</Text>
        {unread ? (
          <Pressable onPress={markAll} hitSlop={8} style={{ marginRight: 14 }}>
            <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }}>{tr('Označi sve pročitano', 'Mark all as read')}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={props.onClose} hitSlop={10} accessibilityLabel={tr('Zatvori', 'Close')}><Icon name="close" size={22} color={C.muted} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 14 + insets.bottom }}>
        {given.length ? (
          <View style={{ borderWidth: 1, borderColor: C.border, backgroundColor: C.card, borderRadius: 12, marginBottom: 12 }}>
            <Pressable onPress={() => setGivenOpen((o) => !o)} style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
              <Icon name="eye-off-outline" size={17} color={C.muted} style={{ marginRight: 8 }} />
              <Text style={{ color: C.muted, flex: 1 }}>{tr('Vaše ocjene čekaju objavu', 'Your ratings awaiting publication')} ({given.length})</Text>
              <Icon name={givenOpen ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
            </Pressable>
            {givenOpen ? (
              <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
                {given.map((g) => (
                  <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: C.cardAlt }}>
                    <Avatar path={g.other_photo} name={g.other_name} size={30} logo={g.direction === 'worker_to_company'} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{g.other_name}</Text>
                      {g.job_title ? <Text style={{ color: C.dim, fontSize: 11 }} numberOfLines={1}>{g.job_title}</Text> : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Stars value={g.stars} size={11} />
                      <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>{tr('najkasnije', 'by')} {shortDate(g.reveal_at)}</Text>
                    </View>
                  </View>
                ))}
                <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
                  {tr('Ocjena se objavljuje kad i druga strana ocijeni vas, a najkasnije navedenog dana.',
                    'A rating is published once the other side rates you too, or on the date shown at the latest.')}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {rows === null ? <Text style={{ color: C.dim, textAlign: 'center', marginTop: 20 }}>{tr('Učitavanje…', 'Loading…')}</Text>
          : rows.length === 0 ? (
            <View style={{ alignItems: 'center', marginTop: 30 }}>
              <Icon name="bell-sleep-outline" size={34} color={C.dim} />
              <Text style={{ color: C.dim, textAlign: 'center', marginTop: 8 }}>{tr('Još nema obavijesti. Ovdje će se skupljati sve obavijesti koje stignu.', 'No notifications yet. Everything you receive will be collected here.')}</Text>
            </View>
          )
          : rows.map((n) => {
            const ic = ICON[n.data?.type ?? ''] ?? { icon: 'bell-outline' as IconName, color: C.muted };
            const isNew = !n.read_at;
            return (
              <Pressable key={n.id} onPress={() => openOne(n)}
                style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 11, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: C.cardAlt, opacity: pressed ? 0.6 : isNew ? 1 : 0.62 })}>
                <Icon name={ic.icon} size={20} color={ic.color} style={{ marginTop: 1 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: isNew ? '800' : '400' }}>{en ? n.title_en || n.title : n.title}</Text>
                  {(en ? n.body_en || n.body : n.body) ? <Text style={{ color: C.muted, fontSize: 13, marginTop: 1 }}>{en ? n.body_en || n.body : n.body}</Text> : null}
                  <Text style={{ color: C.dim, fontSize: 11, marginTop: 3 }}>{when(n.created_at)}</Text>
                </View>
                {isNew ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.sky, marginTop: 6 }} /> : null}
              </Pressable>
            );
          })}
      </ScrollView>
    </>
  );

  if (web) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={props.onClose}>
        <Pressable onPress={props.onClose} style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.55)' }}>
          <Pressable onPress={() => {}} style={{ position: 'absolute', top: 58, right: 14, width: 420, maxHeight: '85%', backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 14, overflow: 'hidden' }}>
            {body}
          </Pressable>
        </Pressable>
      </Modal>
    );
  }
  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>{body}</View>
    </Modal>
  );
}
