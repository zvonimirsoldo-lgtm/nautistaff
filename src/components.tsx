import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInputProps, TextStyle, View, ViewStyle, useWindowDimensions } from 'react-native';
import { Text, TextInput } from './ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, isLight, onThemeStyles } from './theme';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Icon, IconName } from './icons';
import { conditionChips } from './vessel';
import { Alert } from './alert';
import { KeyboardScroll } from './keyboard';
import { tr } from './i18n';

// objašnjenja oznaka (prikazuju se na dodir ⓘ)
const CREW_VERIFIED_NOTICE = () => tr(
  'Administrator NautiStaff Live pregledao je kopiju dokumenata koje je osoba priložila (breveti, svjedodžbe, knjižice). ' +
  'Prije isplovljavanja obavezno provjerite izvornike (ovlaštenja, STCW, pomorska knjižica, osiguranje).',
  'The NautiStaff Live administrator has reviewed copies of the documents this person submitted (licences, certificates, seaman’s book). ' +
  'Before sailing, always check the originals (licences, STCW, seaman’s book, insurance).');
const EMPLOYER_VERIFIED_NOTICE = () => tr(
  'Tvrtka je potvrđena u Sudskom registru RH, a administrator NautiStaff Live pregledao je njezine podatke. ' +
  'Oznaka ne jamči uvjete rada – dogovorite ih s poslodavcem prije ukrcaja.',
  'The company is confirmed in the Croatian Court Register and the NautiStaff Live administrator has reviewed its details. ' +
  'The badge does not guarantee working conditions – agree them with the employer before boarding.');

// ---------- Gumb ----------
type BtnVariant = 'primary' | 'gold' | 'ghost' | 'danger' | 'green';

export function Btn(props: {
  title: string; onPress: () => void; variant?: BtnVariant; loading?: boolean;
  disabled?: boolean; small?: boolean; style?: ViewStyle; icon?: IconName;
}) {
  const v = props.variant ?? 'primary';
  const bg = { primary: C.skyDark, gold: C.amber, ghost: 'transparent', danger: '#7f1d1d', green: C.green }[v];
  const fg = v === 'ghost' ? C.muted : v === 'danger' ? '#fecaca' : v === 'gold' ? '#02142b' : C.bg;   // zlatni gumb: uvijek tamni tekst (čitljivo i u svijetloj temi)
  const off = props.disabled || props.loading;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        props.small && s.btnSmall,
        { backgroundColor: bg, opacity: off ? 0.5 : pressed ? 0.8 : 1 },
        v === 'ghost' && { borderWidth: 1, borderColor: C.border },
        props.style,
      ]}
    >
      {props.loading
        ? <ActivityIndicator color={fg} />
        : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            {props.icon ? <Icon name={props.icon} size={props.small ? 16 : 19} color={fg} style={props.title ? { marginRight: 6 } : undefined} /> : null}
            {props.title ? <Text style={[s.btnText, props.small && { fontSize: 12 }, { color: fg }]}>{props.title}</Text> : null}
          </View>
        )}
    </Pressable>
  );
}

// ---------- Polje za unos ----------
export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.dim} style={[s.input, style]} {...rest} />
    </View>
  );
}

// ---------- Odabir jedne opcije (čipovi) ----------
export function Chips<T extends string | number>(props: {
  label?: string; options: { value: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={{ marginBottom: 10 }}>
      {props.label ? <Text style={s.label}>{props.label}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {props.options.map((o) => {
          const active = o.value === props.value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => props.onChange(o.value)}
              style={[s.chip, { flexDirection: 'row', alignItems: 'center' }, active && { backgroundColor: C.skyDark, borderColor: C.sky }]}
            >
              {o.icon ? <Icon name={o.icon} size={16} color={active ? C.bg : C.sky} style={{ marginRight: 5 }} /> : null}
              <Text style={[s.chipText, active && { color: C.bg }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ---------- Odabir više opcija ----------
export function MultiChips(props: {
  label?: string; options: { value: string; label: string }[]; values: string[]; onChange: (v: string[]) => void;
}) {
  return (
    <View style={{ marginBottom: 10 }}>
      {props.label ? <Text style={s.label}>{props.label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {props.options.map((o) => {
          const active = props.values.includes(o.value);
          return (
            <Pressable
              key={o.value}
              onPress={() => props.onChange(active ? props.values.filter((v) => v !== o.value) : [...props.values, o.value])}
              style={[s.chip, { marginBottom: 6, flexDirection: 'row', alignItems: 'center' }, active && { backgroundColor: C.skyDark, borderColor: C.sky }]}
            >
              {active ? <Icon name="check" size={14} color={C.bg} style={{ marginRight: 4 }} /> : null}
              <Text style={[s.chipText, active && { color: C.bg }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------- Prekidač ----------
export function Toggle(props: { label: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
      {props.icon ? <Icon name={props.icon} size={18} color={C.sky} style={{ marginRight: 8 }} /> : null}
      <Text style={{ color: C.text, fontSize: 13, flex: 1, marginRight: 8 }}>{props.label}</Text>
      <Switch value={props.value} onValueChange={props.onChange} trackColor={{ true: C.skyDark, false: C.border }} />
    </View>
  );
}

// ---------- Plava značka verificiranog profila ----------
// Oznaka verificirane POSADE: zlatno kormilo + zlatni natpis + ⓘ (objašnjenje na dodir)
export function VerifiedBadge(props: { small?: boolean }) {
  const size = props.small ? 11 : 13;
  return (
    <Pressable
      onPress={() => Alert.alert(tr('Verificiran', 'Verified'), CREW_VERIFIED_NOTICE())}
      hitSlop={8}
      style={{
        flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
        backgroundColor: 'rgba(245,158,11,0.12)', borderColor: 'rgba(245,158,11,0.6)', borderWidth: 1, borderRadius: 20,
        paddingHorizontal: props.small ? 7 : 10, paddingVertical: props.small ? 2 : 4,
      }}
    >
      <Image source={require('../assets/helm.png')} style={{ width: size + 2, height: size + 2, marginRight: 4 }} />
      <Text style={{ color: C.amberLight, fontWeight: '700', fontSize: size }}>{tr('Verificiran', 'Verified')}</Text>
      <Text style={{ color: C.amberLight, fontSize: size - 1, marginLeft: 5, opacity: 0.8 }}>ⓘ</Text>
    </Pressable>
  );
}

// ---------- Sklopivi okvir (otvara se dodirom na naslov) ----------
export function Section(props: { title: string; subtitle?: string; initiallyOpen?: boolean; icon?: IconName; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!props.initiallyOpen);
  return (
    <View style={[s.card, { padding: 0, overflow: 'hidden' }]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', padding: 14, opacity: pressed ? 0.7 : 1 })}
      >
        {props.icon ? <Icon name={props.icon} size={22} color={C.sky} style={{ marginRight: 10 }} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontWeight: '900', fontSize: 15 }}>{props.title}</Text>
          {props.subtitle ? <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>{props.subtitle}</Text> : null}
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={C.sky} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12 }}>{props.children}</View> : null}
    </View>
  );
}

// ---------- Kartica, oznaka, prazno stanje ----------
export function Card(props: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[s.card, props.style as ViewStyle]}>{props.children}</View>;
}

export function Badge(props: { text: string; color: string; bg?: string; icon?: IconName }) {
  return (
    <View style={[s.badge, { borderColor: props.color, backgroundColor: props.bg ?? 'transparent', flexDirection: 'row', alignItems: 'center' }]}>
      {props.icon ? <Icon name={props.icon} size={13} color={props.color} style={{ marginRight: 4 }} /> : null}
      <Text numberOfLines={1} style={[s.badgeText, { color: props.color }]}>{props.text}</Text>
    </View>
  );
}

export function Empty(props: { text: string }) {
  return <Text style={s.empty}>{props.text}</Text>;
}

export function Title(props: { children: React.ReactNode; icon?: IconName }) {
  if (!props.icon) return <Text style={s.title}>{props.children}</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name={props.icon} size={22} color={C.sky} style={{ marginRight: 8, marginTop: 4 }} />
      <Text style={[s.title, { flexShrink: 1 }]}>{props.children}</Text>
    </View>
  );
}

// ---------- Uvećana slova (postavke vida) ----------
// true samo kad je na mobitelu uključen veći font; kod normalne veličine sve ostaje kao prije
export function useBigFont(): boolean {
  const { fontScale } = useWindowDimensions();
  return Platform.OS !== 'web' && fontScale > 1.15;
}

// Red gumba (npr. Odustani + Spremi). Normalno jedan do drugoga, desno;
// kod uvećanih slova jedan ispod drugoga (glavni gumb gore) da ne izlaze iz okvira.
export function BtnRow(props: { children: React.ReactNode; style?: ViewStyle }) {
  const big = useBigFont();
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }, props.style,
      big ? { flexDirection: 'column-reverse', justifyContent: 'flex-start', alignItems: 'stretch' } : null]}>
      {props.children}
    </View>
  );
}

// ---------- Ekran s povlačenjem za osvježavanje ----------
export function Screen(props: { children: React.ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <KeyboardScroll
      outerStyle={{ backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
      // web: bez RefreshControl (na webu ionako ne radi, a u Safariju zna blokirati pomicanje); ondje je gumb Osvježi
      refreshControl={props.onRefresh && Platform.OS !== 'web'
        ? <RefreshControl refreshing={!!props.refreshing} onRefresh={props.onRefresh} tintColor={C.sky} />
        : undefined}
    >
      {Platform.OS === 'web' && props.onRefresh ? (
        // na PC-u nema povlačenja prstom za osvježavanje, pa je tu gumb
        <Pressable onPress={props.onRefresh} style={{ alignSelf: 'flex-end', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: C.border, marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="refresh" size={15} color={C.muted} style={{ marginRight: 4 }} />
            <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12 }}>{props.refreshing ? tr('Osvježavam…', 'Refreshing…') : tr('Osvježi', 'Refresh')}</Text>
          </View>
        </Pressable>
      ) : null}
      {props.children}
    </KeyboardScroll>
  );
}

// ---------- Donja navigacija ----------
// Pomorske ikone (MaterialCommunityIcons iz @expo/vector-icons - dolazi s Expoom, bez novog APK-a)
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

// DONJA TRAKA (stil C): pomorske ikone + istaknuti okrugli gumb za glavnu radnju (center)
export function TabBar<T extends string>(props: {
  tabs: { id: T; label: string; icon?: IconName; badge?: number; center?: 'sky' | 'gold' }[];
  active: T; onChange: (t: T) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {props.tabs.map((t) => {
        const active = t.id === props.active;
        if (t.center && t.icon) {
          const gold = t.center === 'gold';
          return (
            <Pressable key={t.id} onPress={() => props.onChange(t.id)} style={s.tab}>
              <View style={[s.fab, gold ? s.fabGold : s.fabSky, active && { borderColor: gold ? C.amberLight : '#e0f2fe' }]}>
                <MaterialCommunityIcons name={t.icon} size={28} color={!gold && isLight() ? '#ffffff' : '#02142b'} />
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.tabText, { color: active ? C.text : C.muted, marginTop: 2 }]}>{t.label}</Text>
              {t.badge ? <View style={[s.tabBadge, { top: -26 }]}><Text style={s.tabBadgeText}>{t.badge}</Text></View> : null}
            </Pressable>
          );
        }
        return (
          <Pressable key={t.id} onPress={() => props.onChange(t.id)} style={s.tab}>
            {/* broj (npr. dokumenti na provjeri) uvijek uz samu ikonu, i na širokom ekranu */}
            <View>
              {t.icon ? <MaterialCommunityIcons name={t.icon} size={24} color={active ? C.sky : C.muted} /> : null}
              {t.badge ? <View style={[s.tabBadge, { top: -6, right: -12 }]}><Text style={s.tabBadgeText}>{t.badge}</Text></View> : null}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.tabText, active && { color: C.sky }, t.icon ? { marginTop: 2 } : null]}>{t.label}</Text>
            <View style={[s.tabLine, active && { backgroundColor: C.sky }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

// SKUPINE NA EKRANU (stil 2): ikona + naziv, aktivna podcrtana, broj kao zlatna značka
export function SegmentTabs<T extends string>(props: {
  options: { value: T; label: string; icon: IconName; count?: number }[];
  value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, marginBottom: 14 }}>
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <Pressable key={o.value} onPress={() => props.onChange(o.value)}
            style={{ flex: 1, alignItems: 'center', paddingTop: 6, paddingBottom: 8, borderBottomWidth: 3, borderBottomColor: on ? C.sky : 'transparent', marginBottom: -1 }}>
            <View>
              <MaterialCommunityIcons name={o.icon} size={24} color={on ? C.sky : C.muted} />
              {o.count ? (
                <View style={{ position: 'absolute', top: -6, right: -16, backgroundColor: C.amber, borderRadius: 9, minWidth: 18, paddingHorizontal: 4, alignItems: 'center' }}>
                  <Text style={{ color: '#02142b', fontSize: 10, fontWeight: '800' }}>{o.count}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: on ? C.sky : C.muted, fontWeight: '700', fontSize: 13, marginTop: 3 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- Kratke obavijesti na vrhu ekrana ----------
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider(props: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const show = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {props.children}
      {msg ? (
        <Pressable onPress={() => setMsg(null)} style={[s.toast, { top: insets.top + 10 }]}>
          <Text style={s.toastText}>{msg}</Text>
        </Pressable>
      ) : null}
    </ToastCtx.Provider>
  );
}

// stilovi se ponovno izračunaju pri promjeni teme (svijetla/tamna)
const makeStyles = () => StyleSheet.create({
  btn: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 10 },
  btnText: { fontWeight: '800', fontSize: 14, letterSpacing: 0.3 },
  label: { color: C.muted, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  input: {
    backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 12,
    color: C.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
  },
  chip: {
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 7, marginRight: 6,
  },
  chipText: { color: C.muted, fontWeight: '700', fontSize: 12 },
  card: { backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 18, padding: 12, marginBottom: 12 },
  badge: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  empty: { color: C.dim, textAlign: 'center', marginTop: 40, fontSize: 14 },
  title: { color: C.text, fontWeight: '900', fontSize: 16, marginBottom: 12 },
  tabBar: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: C.bar, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6, paddingHorizontal: 6, overflow: 'visible' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingTop: 4, paddingBottom: 2 },
  tabText: { color: C.muted, fontWeight: '700', fontSize: 12 },
  tabLine: { width: 22, height: 3, borderRadius: 2, marginTop: 3, backgroundColor: 'transparent' },
  fab: {
    width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginTop: -30,
    borderWidth: 3, borderColor: C.bg, elevation: 8, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 0 },
  },
  fabSky: { backgroundColor: C.sky, shadowColor: C.sky },
  fabGold: { backgroundColor: C.amber, shadowColor: C.amber },
  tabBadge: { position: 'absolute', top: 2, right: 14, backgroundColor: '#ef4444', borderRadius: 9, minWidth: 18, paddingHorizontal: 4, alignItems: 'center' },
  tabBadgeText: { color: 'white', fontSize: 10, fontWeight: '800' },
  toast: {
    position: 'absolute', left: 16, right: 16, backgroundColor: C.toast, borderColor: C.sky,
    borderWidth: 1, borderRadius: 16, padding: 14, elevation: 10, zIndex: 100,
  },
  toastText: { color: '#f8fafc', fontWeight: '700', fontSize: 13 },
});
export let s = makeStyles();
onThemeStyles(() => { s = makeStyles(); });

// Oznaka verificiranog POSLODAVCA: zlatno kormilo + zlatni natpis + ⓘ (objašnjenje na dodir)
export function HelmVerified(props: { label?: string; size?: number; extra?: string }) {
  const size = props.size ?? 13;
  return (
    <Pressable onPress={() => Alert.alert(tr('Verificiran poslodavac', 'Verified employer'), EMPLOYER_VERIFIED_NOTICE())} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Image source={require('../assets/helm.png')} style={{ width: size + 3, height: size + 3, marginRight: 5 }} />
      <Text style={{ color: C.amberLight, fontSize: size, fontWeight: '700' }}>
        {props.label ?? tr('Verificiran', 'Verified')}{props.extra ?? ''}
      </Text>
      <Text style={{ color: C.amberLight, fontSize: size - 1, marginLeft: 5, opacity: 0.8 }}>ⓘ</Text>
    </Pressable>
  );
}

// Uvjeti za posadu kao oznake (smještaj, prehrana); dobri uvjeti zeleno
export function CondRow(props: { cabin?: string | null; food?: string | null; allowance?: number | null }) {
  const chips = conditionChips(props.cabin, props.food, props.allowance);
  if (!chips.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
      {chips.map((c) => (
        <View key={c.text} style={{
          flexDirection: 'row', alignItems: 'center',
          paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1,
          borderColor: c.good ? 'rgba(52,211,153,0.5)' : C.border, backgroundColor: c.good ? 'rgba(52,211,153,0.08)' : 'transparent',
        }}>
          <Icon name={c.icon} size={14} color={c.good ? C.green : C.muted} style={{ marginRight: 5 }} />
          <Text style={{ color: c.good ? C.green : C.muted, fontSize: 12, fontWeight: '600' }}>{c.text}</Text>
        </View>
      ))}
    </View>
  );
}



// DUŽI TEKST (opis oglasa): skraćen na nekoliko redaka uz "Prikaži više" / "Prikaži manje"
export function LongText(props: { text: string; lines?: number; style?: TextStyle }) {
  const lines = props.lines ?? 5;
  const [open, setOpen] = useState(false);
  const t = props.text.trim();
  // procjena: puno znakova ili puno redaka -> skrati
  const long = t.length > 280 || t.split('\n').length > lines;
  return (
    <View>
      <Text style={props.style} numberOfLines={long && !open ? lines : undefined}>{t}</Text>
      {long ? (
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 4, flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ color: C.sky, fontWeight: '800', fontSize: 13 }}>{open ? tr('Prikaži manje', 'Show less') : tr('Prikaži više', 'Show more')}</Text>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.sky} />
        </Pressable>
      ) : null}
    </View>
  );
}
