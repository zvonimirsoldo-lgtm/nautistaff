// BLOKIRANJE KORISNIKA (v2.44)
// Kad jedan blokira drugoga (vrijedi u oba smjera): posada ne vidi oglase te tvrtke
// i ne može se na njih prijaviti, poslodavac ne vidi prijave blokirane posade.
// Odblokiranje: Privatnost i račun -> Blokirani korisnici.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Text } from './ui';
import { C } from './theme';
import { Icon } from './icons';
import { supabase } from './supabase';
import { tr } from './i18n';
import { Avatar } from './avatar';
import { useToast } from './components';
import { errorText } from './utils';

type Blocked = { user_id: string; name: string; photo: string | null; is_company: boolean; created_at: string };

// promjena blokade -> osvježi popise (gumbi, popis blokiranih, prijave kod poslodavca, ponude)
export const blockListeners = new Set<() => void>();
const changed = () => blockListeners.forEach((f) => f());

// ID-jevi korisnika koje sam blokirao (bez SQL nadogradnje 19: prazno)
export function useMyBlockedIds(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('user_blocks').select('blocked_id');
    setIds(error ? new Set() : new Set(((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id)));
  }, []);
  useEffect(() => { load(); blockListeners.add(load); return () => { blockListeners.delete(load); }; }, [load]);
  return ids;
}

// Gumb "Blokiraj" / "Odblokiraj" na dnu profila (posade ili tvrtke)
export function BlockButton(props: { userId: string | null | undefined; name: string; company?: boolean; onBlocked?: () => void }) {
  const toast = useToast();
  const blocked = useMyBlockedIds();
  const [busy, setBusy] = useState(false);
  const { data: me } = useSessionId();
  if (!props.userId || props.userId === me) return null;
  const isBlocked = blocked.has(props.userId);

  async function run(block: boolean) {
    setBusy(true);
    const { error } = await supabase.rpc(block ? 'block_user' : 'unblock_user', { p_user: props.userId });
    setBusy(false);
    if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
    changed();
    toast(block ? tr(`${props.name} je blokiran`, `${props.name} is blocked`) : tr(`${props.name} je odblokiran`, `${props.name} is unblocked`));
    if (block) props.onBlocked?.();
  }

  function ask() {
    if (isBlocked) return run(false);
    Alert.alert(
      tr(`Blokirati ${props.name}?`, `Block ${props.name}?`),
      props.company
        ? tr('Nećete vidjeti oglase ove tvrtke ni dobivati obavijesti o njima, a tvrtka neće vidjeti vaše prijave. Blokadu možete ukloniti u Privatnost i račun → Blokirani korisnici.',
          'You will not see this company\'s jobs or get notifications about them, and the company will not see your applications. You can undo this in Privacy and account → Blocked users.')
        : tr('Ova osoba neće vidjeti vaše oglase niti se moći prijaviti na njih, a vi nećete vidjeti njezine prijave. Blokadu možete ukloniti u Privatnost i račun → Blokirani korisnici.',
          'This person will not see your jobs or be able to apply, and you will not see their applications. You can undo this in Privacy and account → Blocked users.'),
      [
        { text: tr('Odustani', 'Cancel'), style: 'cancel' },
        { text: tr('Blokiraj', 'Block'), style: 'destructive', onPress: () => run(true) },
      ],
    );
  }

  return (
    <Pressable onPress={ask} disabled={busy} hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'center', marginTop: 20, opacity: busy ? 0.5 : 1 }}>
      <Icon name={isBlocked ? 'account-check-outline' : 'account-cancel-outline'} size={16} color={isBlocked ? C.muted : C.dim} style={{ marginRight: 6 }} />
      <Text style={{ color: isBlocked ? C.muted : C.dim, fontSize: 13 }}>
        {isBlocked ? tr('Odblokiraj', 'Unblock') : props.company ? tr('Blokiraj tvrtku', 'Block company') : tr('Blokiraj korisnika', 'Block user')}
      </Text>
    </Pressable>
  );
}

function useSessionId() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setId(data.user?.id ?? null)); }, []);
  return { data: id };
}

// Popis blokiranih (Privatnost i račun)
export function BlockedList() {
  const toast = useToast();
  const [rows, setRows] = useState<Blocked[] | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_blocks');
    setRows(error ? [] : ((data ?? []) as Blocked[]));
  }, []);
  useEffect(() => { load(); blockListeners.add(load); return () => { blockListeners.delete(load); }; }, [load]);

  async function unblock(b: Blocked) {
    const { error } = await supabase.rpc('unblock_user', { p_user: b.user_id });
    if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
    changed();
    toast(tr(`${b.name} je odblokiran`, `${b.name} is unblocked`));
  }

  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <Icon name="account-cancel-outline" size={16} color={C.muted} style={{ marginRight: 6 }} />
        <Text style={{ color: C.muted, fontSize: 13, fontWeight: '700' }}>{tr('Blokirani korisnici', 'Blocked users')}</Text>
      </View>
      {rows === null ? null
        : rows.length === 0 ? (
          <Text style={{ color: C.dim, fontSize: 12 }}>
            {tr('Nikoga niste blokirali. Korisnika ili tvrtku možete blokirati na dnu njihova profila.', 'You have not blocked anyone. You can block a user or company at the bottom of their profile.')}
          </Text>
        ) : rows.map((b) => (
          <View key={b.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <Avatar path={b.photo} name={b.name} size={30} logo={b.is_company} />
            <Text style={{ color: C.text, flex: 1 }} numberOfLines={1}>{b.name}</Text>
            <Pressable onPress={() => unblock(b)} hitSlop={6} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: C.border }}>
              <Text style={{ color: C.sky, fontSize: 12, fontWeight: '700' }}>{tr('Odblokiraj', 'Unblock')}</Text>
            </Pressable>
          </View>
        ))}
    </View>
  );
}
