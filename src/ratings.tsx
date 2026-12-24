// MEĐUSOBNE OCJENE (v2.31)
// - ocjenjuje se samo prihvaćena suradnja nakon završetka posla (60 dana roka)
// - obje strane "naslijepo": ocjena se vidi kad ocijene oboje ili nakon 14 dana
// - zvjezdice 1-5, gotove oznake i kratak komentar (do 300 znakova)
// - prosjek se prikazuje tek od 3 ocjene (do tada "Nova posada" / "Novi poslodavac")
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from './ui';
import { C } from './theme';
import { Icon } from './icons';
import { supabase } from './supabase';
import { Btn, Card, useToast } from './components';
import { Avatar } from './avatar';
import { Alert } from './alert';
import { categoryName, errorText } from './utils';
import ReportModal, { ReportTarget } from './report';
import { KeyboardPad } from './keyboard';
import { getLang, tr } from './i18n';

export type Direction = 'worker_to_company' | 'company_to_worker';

export const MIN_RATINGS = 3;

export const TAGS: Record<Direction, string[]> = {
  worker_to_company: ['Isplata na vrijeme', 'Dobri uvjeti', 'Korektan odnos', 'Dobra organizacija', 'Uredan brod', 'Preporučujem'],
  company_to_worker: ['Točan', 'Pouzdan', 'Stručan', 'Timski igrač', 'Ljubazan s gostima', 'Preporučujem'],
};
const STAR_TEXT = () => tr('|Loše|Slabo|Dobro|Vrlo dobro|Odlično', '|Poor|Weak|Good|Very good|Excellent').split('|');
// oznake se u bazu spremaju na hrvatskom; ovo je samo prikaz na engleskom
const TAG_EN: Record<string, string> = {
  'Isplata na vrijeme': 'Paid on time', 'Dobri uvjeti': 'Good conditions', 'Korektan odnos': 'Fair treatment',
  'Dobra organizacija': 'Well organised', 'Uredan brod': 'Tidy boat', 'Preporučujem': 'Recommended',
  'Točan': 'Punctual', 'Pouzdan': 'Reliable', 'Stručan': 'Skilled', 'Timski igrač': 'Team player', 'Ljubazan s gostima': 'Friendly with guests',
};
export const tagLabel = (t: string) => tr(t, TAG_EN[t] ?? t);

// 1 ocjena, 2-4 ocjene, 5+ ocjena (21 ocjena, 22 ocjene…)
export function ocjenaWord(n: number): string {
  if (getLang() === 'en') return n === 1 ? 'rating' : 'ratings';
  const d = n % 10, h = n % 100;
  if (d === 1 && h !== 11) return 'ocjena';
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return 'ocjene';
  return 'ocjena';
}

const fmt1 = (n: number) => n.toFixed(1).replace('.', ',');
const monthYear = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'hr-HR', { month: 'long', year: 'numeric' }) : '';

export function Stars(props: { value: number; size?: number }) {
  const size = props.size ?? 14;
  return (
    <View style={{ flexDirection: 'row' }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name={i <= props.value ? 'star' : 'star-outline'} size={size} color={i <= props.value ? C.amberLight : '#334155'} />
      ))}
    </View>
  );
}

// "★ 4,8 (6)" ili "Nova posada" / "Novi poslodavac"
export function RatingLine(props: { rating?: number | null; count?: number | null; company?: boolean; size?: number; onPress?: () => void }) {
  const size = props.size ?? 13;
  const count = props.count ?? 0;
  const body = count >= MIN_RATINGS && props.rating != null ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="star" size={size + 1} color={C.amberLight} />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: size }}>{fmt1(Number(props.rating))}</Text>
      <Text style={{ color: C.muted, fontSize: size }}>({count})</Text>
    </View>
  ) : (
    <View style={{ borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, alignSelf: 'flex-start' }}>
      <Text style={{ color: C.muted, fontSize: size - 1 }}>{props.company ? tr('Novi poslodavac', 'New employer') : tr('Nova posada', 'New crew')}</Text>
    </View>
  );
  if (!props.onPress) return body;
  return <Pressable onPress={props.onPress} hitSlop={6}>{body}</Pressable>;
}

function Tag(props: { text: string; on?: boolean; onPress?: () => void }) {
  const el = (
    <View style={{
      borderWidth: 1, borderColor: props.on ? C.sky : C.border, backgroundColor: props.on ? 'rgba(56,189,248,0.12)' : 'transparent',
      borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginRight: 6, marginTop: 6,
    }}>
      <Text style={{ color: props.on ? '#7dd3fc' : '#cbd5e1', fontSize: 12 }}>{props.text}</Text>
    </View>
  );
  return props.onPress ? <Pressable onPress={props.onPress}>{el}</Pressable> : el;
}

// ---------------------------------------------------------------------
// OCJENJIVANJE (donji prozor)
// ---------------------------------------------------------------------
export type PendingRating = {
  application_id: string; direction: Direction; job_title: string; category: string;
  start_at: string; end_at: string | null; rate_until: string;
  other_name: string; other_photo: string | null; company_name: string;
};

export function RateModal(props: { item: PendingRating | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const it = props.item;

  useEffect(() => { setStars(0); setTags([]); setComment(''); }, [it?.application_id]);
  if (!it) return null;
  const toCompany = it.direction === 'worker_to_company';

  async function send() {
    if (!it) return;
    if (!stars) return Alert.alert(tr('Ocjena', 'Rating'), tr('Odaberite broj zvjezdica.', 'Choose the number of stars.'));
    setBusy(true);
    const { error } = await supabase.rpc('submit_rating', {
      p_application: it.application_id, p_stars: stars, p_tags: tags, p_comment: comment.trim(),
    });
    setBusy(false);
    if (error) return Alert.alert(tr('Ocjena nije poslana', 'Rating not sent'), errorText(error));
    toast(tr('Hvala! Ocjena je poslana.', 'Thank you! Your rating has been sent.'));
    props.onDone();
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={props.onClose}>
      <KeyboardPad style={{ backgroundColor: 'rgba(2,6,23,0.65)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: C.border, maxHeight: '92%', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <View style={{ width: 40, height: 4, backgroundColor: '#334155', borderRadius: 2, alignSelf: 'center', marginBottom: 12 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar path={it.other_photo} name={it.other_name} size={48} logo={toCompany} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: '800', fontSize: 17 }}>{tr('Ocijenite suradnju', 'Rate the collaboration')}</Text>
                <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={2}>
                  {it.other_name} · {categoryName(it.category)} · {it.job_title}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 16, gap: 4 }}>
              {[1, 2, 3, 4, 5].map((i) => (
                <Pressable key={i} onPress={() => setStars(i)} hitSlop={4}>
                  <Icon name={i <= stars ? 'star' : 'star-outline'} size={40} color={i <= stars ? C.amberLight : '#475569'} />
                </Pressable>
              ))}
            </View>
            <Text style={{ color: C.muted, textAlign: 'center', marginTop: 2 }}>{stars ? STAR_TEXT()[stars] : tr('Dodirnite zvjezdice', 'Tap the stars')}</Text>

            <Text style={{ color: C.muted, fontSize: 13, marginTop: 14 }}>
              {toCompany ? tr('Što je bilo dobro?', 'What was good?') : tr('Kakav je bio/la?', 'How were they?')} {tr('(neobavezno)', '(optional)')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {TAGS[it.direction].map((t) => (
                <Tag key={t} text={tagLabel(t)} on={tags.includes(t)}
                  onPress={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))} />
              ))}
            </View>

            <Text style={{ color: C.muted, fontSize: 13, marginTop: 14, marginBottom: 6 }}>{tr('Komentar (neobavezno)', 'Comment (optional)')}</Text>
            <TextInput
              value={comment} onChangeText={setComment} maxLength={300} multiline
              placeholder={toCompany ? tr('npr. Sve dogovoreno je ispoštovano.', 'e.g. Everything agreed was respected.') : tr('npr. Odličan s gostima, uvijek točan.', 'e.g. Great with guests, always on time.')}
              placeholderTextColor={C.dim}
              style={{ minHeight: 70, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, color: C.text, backgroundColor: C.bg, textAlignVertical: 'top', fontSize: 15 }}
            />
            <Text style={{ color: C.dim, fontSize: 11, textAlign: 'right', marginTop: 2 }}>{comment.length} / 300</Text>

            <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
              <Icon name="eye-off-outline" size={14} color={C.dim} />
              <Text style={{ color: C.dim, fontSize: 12, flex: 1 }}>
                {tr('Ocjena se prikazuje kad ocijenite oboje ili nakon 14 dana. Pišite o suradnji – bez uvreda i osobnih podataka. Poslanu ocjenu nije moguće mijenjati.',
                  'The rating is shown once you have both rated or after 14 days. Write about the collaboration – no insults or personal data. A sent rating cannot be changed.')}
              </Text>
            </View>

            <Btn title={tr('Pošalji ocjenu', 'Send rating')} onPress={send} loading={busy} style={{ marginTop: 14 }} />
            <Btn title={tr('Kasnije', 'Later')} variant="ghost" onPress={props.onClose} style={{ marginTop: 8 }} />
          </ScrollView>
        </View>
      </KeyboardPad>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// SURADNJE KOJE ČEKAJU OCJENU (kartice na vrhu Prijava / Oglasa)
// ---------------------------------------------------------------------
type Given = {
  id: string; application_id: string; direction: Direction; stars: number; created_at: string;
  reveal_at: string; other_name: string; other_photo: string | null; job_title: string | null;
};
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' });

// openId: dodir na obavijest "Ocijenite suradnju" odmah otvara prozor za tu suradnju
export function PendingRatings(props: { refreshKey?: number; openId?: string | null }) {
  const [items, setItems] = useState<PendingRating[]>([]);
  const [given, setGiven] = useState<Given[]>([]);
  const [open, setOpen] = useState<PendingRating | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [p, g] = await Promise.all([supabase.rpc('my_pending_ratings'), supabase.rpc('my_given_ratings')]);
    setItems(p.error ? [] : ((p.data ?? []) as PendingRating[]));   // bez SQL nadogradnje: ništa ne prikazuj
    setGiven(g.error ? [] : ((g.data ?? []) as Given[]));
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load, props.refreshKey]);
  useEffect(() => {
    if (!loaded || !props.openId) return;
    const it = items.find((x) => x.application_id === props.openId);
    if (it) setOpen(it);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, props.openId]);

  if (!items.length && !given.length) return null;
  return (
    <View>
      {items.map((it) => {
        const toCompany = it.direction === 'worker_to_company';
        return (
          <Card key={it.application_id} style={{ borderColor: C.amberLight, backgroundColor: 'rgba(251,191,36,0.06)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar path={it.other_photo} name={it.other_name} size={40} logo={toCompany} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: '800' }}>
                  {toCompany ? tr(`Kako je bilo kod ${it.other_name}?`, `How was it at ${it.other_name}?`) : tr(`Kako je bilo raditi s ${it.other_name}?`, `How was it working with ${it.other_name}?`)}
                </Text>
                <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={1}>
                  {categoryName(it.category)} · {it.job_title}
                </Text>
                <Text style={{ color: C.dim, fontSize: 11 }}>
                  {tr('Ocijenite do', 'Rate by')} {new Date(it.rate_until).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'hr-HR')}
                </Text>
              </View>
            </View>
            <Btn title={tr('Ocijeni', 'Rate')} icon="star-outline" variant="gold" small onPress={() => setOpen(it)} style={{ marginTop: 10 }} />
          </Card>
        );
      })}
      {given.map((g) => (
        <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 10, marginBottom: 10 }}>
          <Avatar path={g.other_photo} name={g.other_name} size={32} logo={g.direction === 'worker_to_company'} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: C.text, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>{g.other_name}</Text>
              <Stars value={g.stars} size={12} />
            </View>
            <View style={{ flexDirection: 'row', gap: 5, marginTop: 2 }}>
              <Icon name="eye-off-outline" size={13} color={C.dim} style={{ marginTop: 1 }} />
              <Text style={{ color: C.dim, fontSize: 12, flex: 1 }}>
                {tr(`Vaša ocjena je spremljena. Prikazat će se kad ${g.other_name} ocijeni vas, a najkasnije ${dayMonth(g.reveal_at)}.`,
                  `Your rating is saved. It will be shown once ${g.other_name} rates you, or on ${dayMonth(g.reveal_at)} at the latest.`)}
              </Text>
            </View>
          </View>
        </View>
      ))}
      <RateModal item={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />
    </View>
  );
}

// ---------------------------------------------------------------------
// PRIMLJENE OCJENE (profil posade, kartica Tvrtka, prozor kod kandidata)
// ---------------------------------------------------------------------
type Received = {
  id: string; direction: Direction; stars: number; tags: string[]; comment: string; created_at: string;
  job_title: string | null; category: string | null; job_end: string | null; rater_name: string; rater_photo: string | null;
};

export function RatingsList(props: { userId: string; company?: boolean; emptyText?: string; canReport?: boolean }) {
  const [rows, setRows] = useState<Received[] | null>(null);
  const [report, setReport] = useState<ReportTarget>(null);

  useEffect(() => {
    let live = true;
    supabase.rpc('ratings_for', { p_user: props.userId }).then(({ data, error }) => {
      if (live) setRows(error ? [] : ((data ?? []) as Received[]));
    });
    return () => { live = false; };
  }, [props.userId]);

  if (rows === null) return <Text style={{ color: C.dim, marginVertical: 8 }}>{tr('Učitavanje ocjena…', 'Loading ratings…')}</Text>;
  const mine = rows.filter((r) => r.direction === (props.company ? 'worker_to_company' : 'company_to_worker'));
  if (!mine.length) {
    return <Text style={{ color: C.dim, marginVertical: 8 }}>{props.emptyText ?? tr('Još nema ocjena.', 'No ratings yet.')}</Text>;
  }
  const avg = mine.reduce((a, r) => a + r.stars, 0) / mine.length;
  const tagCount = new Map<string, number>();
  mine.forEach((r) => (r.tags ?? []).forEach((t) => tagCount.set(t, (tagCount.get(t) ?? 0) + 1)));
  const topTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        {mine.length >= MIN_RATINGS
          ? <><Icon name="star" size={18} color={C.amberLight} /><Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{fmt1(avg)}</Text></>
          : null}
        <Text style={{ color: C.muted }}>
          {mine.length} {ocjenaWord(mine.length)}
          {mine.length < MIN_RATINGS ? tr(` · prosjek se prikazuje od ${MIN_RATINGS} ocjene`, ` · the average is shown from ${MIN_RATINGS} ratings`) : ''}
        </Text>
      </View>
      {topTags.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
          {topTags.map(([t, n]) => <Tag key={t} text={`${tagLabel(t)} ×${n}`} />)}
        </View>
      ) : null}

      {mine.map((r) => (
        <View key={r.id} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginTop: 8, backgroundColor: C.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar path={r.rater_photo} name={r.rater_name} size={34} logo={r.direction === 'company_to_worker'} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{r.rater_name}</Text>
              <Text style={{ color: C.dim, fontSize: 12 }} numberOfLines={1}>
                {[r.category ? categoryName(r.category) : null, monthYear(r.job_end)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Stars value={r.stars} />
          </View>
          {r.comment ? <Text style={{ color: C.text, marginTop: 8 }}>„{r.comment}”</Text> : null}
          {r.tags?.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{r.tags.map((t) => <Tag key={t} text={tagLabel(t)} />)}</View>
          ) : null}
          {props.canReport !== false ? (
            <Pressable onPress={() => setReport({ ratingId: r.id, label: tr(`ocjenu od ${r.rater_name}`, `rating from ${r.rater_name}`) })} hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 6 }}>
              <Icon name="flag-outline" size={13} color={C.dim} />
              <Text style={{ color: C.dim, fontSize: 12 }}>{tr('Prijavi ocjenu', 'Report rating')}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <ReportModal target={report} onClose={() => setReport(null)} />
    </View>
  );
}

// Prozor s ocjenama (npr. poslodavac gleda kandidata)
export function RatingsModal(props: { user: { id: string; name: string; photo?: string | null; company?: boolean } | null; onClose: () => void }) {
  const u = props.user;
  return (
    <Modal visible={!!u} transparent animationType="fade" onRequestClose={props.onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 14 }}>
        <View style={{ width: '100%', maxWidth: 560, maxHeight: '90%', alignSelf: 'center', backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
            {u ? <Avatar path={u.photo} name={u.name} size={40} logo={u.company} /> : null}
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, flex: 1 }} numberOfLines={1}>{u?.name}</Text>
            <Pressable onPress={props.onClose} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 14 }}>
            {u ? <RatingsList userId={u.id} company={u.company} emptyText={u.company ? tr('Ovaj poslodavac još nema ocjena.', 'This employer has no ratings yet.') : tr('Još nema ocjena – nova posada.', 'No ratings yet – new crew.')} /> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
