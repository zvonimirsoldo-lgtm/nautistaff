import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { IconName, IconText } from '../../icons';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { tr } from '../../i18n';
import { contactLabel } from '../../contact';
import { useNotificationTap } from '../../push';
import { Btn, Card, Field, Screen, TabBar, Title, useToast, BtnRow } from '../../components';
import { C } from '../../theme';
import { errorText } from '../../utils';
import { RegistryCheck, RegistryInfo } from '../../registry';
import CompanySetupScreen from './CompanySetupScreen';
import MyJobsScreen from './MyJobsScreen';
import PostJobScreen, { EditInfo, RepostData } from './PostJobScreen';
import FleetScreen, { loadVessels } from './FleetScreen';
import { fleetLines } from '../../vessel';
import { HelmVerified } from '../../components';
import InviteButton from '../../invite';
import { PhotoEditor } from '../../avatar';
import { CompanyProfileModal } from '../../profileView';
import { RatingLine, RatingsList, ocjenaWord } from '../../ratings';
import { Section } from '../../components';

type Company = RegistryInfo & { id: string; owner_id: string; name: string; fleet: string; base: string; verified: boolean; package: string; rating: number | null;
  logo_path?: string | null; rating_count?: number };
type Tab = 'jobs' | 'post' | 'fleet' | 'company';

export default function EmployerApp(props: { userId: string }) {
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('jobs');
  const [refreshKey, setRefreshKey] = useState(0);
  const [news, setNews] = useState(0);
  const [repost, setRepost] = useState<{ data: RepostData; n: number; edit?: EditInfo } | null>(null);
  const [preVessel, setPreVessel] = useState<{ id: string; n: number } | null>(null);   // "+ Oglas" iz tablice flote (web)
  const toast = useToast();
  // dodir na obavijest (novi kandidat, odustajanje, ocjena): otvori Oglase i taj oglas
  const [focus, setFocus] = useState<{ job?: string; rating?: string; n: number } | null>(null);
  useNotificationTap((d) => {
    if (d.type === 'application' || d.type === 'quit' || d.type === 'rating') {
      setFocus((f) => ({ job: d.job_id, rating: d.type === 'rating' ? d.application_id : undefined, n: (f?.n ?? 0) + 1 }));
      setTab('jobs'); setNews(0);
    }
  });

  const loadCompany = useCallback(async () => {
    const { data } = await supabase.from('companies').select('*').eq('owner_id', props.userId).maybeSingle();
    setCompany((data as Company) ?? null);
    setLoading(false);
  }, [props.userId]);

  useEffect(() => { loadCompany(); }, [loadCompany]);

  // REAL-TIME: novi kandidat stiže odmah (sigurnosna pravila puštaju samo prijave na MOJE oglase)
  useEffect(() => {
    if (!company) return;
    const channel = supabase
      .channel(`employer-${company.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, (payload) => {
        if (payload.eventType === 'INSERT' || (payload.new as { status?: string })?.status === 'pending') {
          toast(tr('Novi kandidat se prijavio na vaš oglas!', 'A new candidate has applied to your job!'));
          setNews((n) => n + 1);
        }
        setRefreshKey((k) => k + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [company, toast]);

  if (loading) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.sky} /></View>;
  }
  if (!company) {
    return <CompanySetupScreen userId={props.userId} onCreated={loadCompany} />;
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'jobs' && (
          <MyJobsScreen
            key={`jobs-${focus?.n ?? 0}`}
            focusJob={focus?.job}
            focusRating={focus?.rating}
            companyId={company.id}
            companyName={company.name}
            refreshKey={refreshKey}
            onRepost={(data) => { setPreVessel(null); setRepost((r) => ({ data, n: (r?.n ?? 0) + 1 })); setTab('post'); }}
            onEdit={(data, edit) => { setPreVessel(null); setRepost((r) => ({ data, edit, n: (r?.n ?? 0) + 1 })); setTab('post'); }}
          />
        )}
        {tab === 'post' && (
          <PostJobScreen
            key={repost ? `repost-${repost.n}` : preVessel ? `vessel-${preVessel.n}` : 'new'}
            companyId={company.id}
            prefill={repost?.data ?? null}
            edit={repost?.edit ?? null}
            onCancel={() => { setRepost(null); setTab('jobs'); }}
            vesselId={preVessel?.id ?? null}
            onPosted={(edited) => { toast(edited ? tr('Izmjene su spremljene.', 'Changes saved.') : tr('Ponuda objavljena. Posada je vidi odmah.', 'Job posted. Crew see it right away.')); setRepost(null); setPreVessel(null); setTab('jobs'); setRefreshKey((k) => k + 1); }}
          />
        )}
        {tab === 'fleet' && (
          <FleetScreen
            companyId={company.id}
            legacyFleet={company.fleet}
            onPostFor={(id) => { setRepost(null); setPreVessel((p) => ({ id, n: (p?.n ?? 0) + 1 })); setTab('post'); }}
          />
        )}
        {tab === 'company' && <CompanyScreen company={company} onSaved={loadCompany} onOpenFleet={() => setTab('fleet')} />}
      </View>
      <TabBar
        tabs={[
          { id: 'jobs', label: tr('Oglasi', 'Jobs'), icon: 'radar', badge: news },
          { id: 'post', label: tr('Objava', 'Post'), icon: 'plus', center: 'gold' },
          { id: 'fleet', label: tr('Flota', 'Fleet'), icon: 'sail-boat' },
          { id: 'company', label: tr('Tvrtka', 'Company'), icon: 'ship-wheel' },
        ]}
        active={tab}
        onChange={(t) => { setTab(t); setFocus((f) => (f ? { n: f.n } : null)); if (t === 'jobs') setNews(0); if (t === 'post') { setRepost(null); setPreVessel(null); } }}
      />
    </View>
  );
}

type Contact = { id?: string; label: string; phone: string; is_main: boolean };

function CompanyScreen(props: { company: Company; onSaved: () => void; onOpenFleet: () => void }) {
  const c = props.company;
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);   // "kako me vide drugi"
  const [name, setName] = useState(c.name);
  const [base, setBase] = useState(c.base);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [draft, setDraft] = useState<Contact[]>([]);
  const [fleet, setFleet] = useState<{ icon: IconName; text: string }[]>([]);
  const [fleetCount, setFleetCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const loadContacts = useCallback(async () => {
    const { data } = await supabase.from('company_contacts').select('id, label, phone, is_main')
      .eq('company_id', c.id).order('is_main', { ascending: false }).order('created_at');
    setContacts((data ?? []) as Contact[]);
  }, [c.id]);

  useEffect(() => {
    loadContacts();
    loadVessels(c.id).then((v) => {
      setFleetCount(v.length);
      setFleet(fleetLines(v));
    });
  }, [loadContacts, c.id]);

  function startEdit() {
    setName(c.name); setBase(c.base);
    setDraft(contacts.length ? contacts.map((x) => ({ ...x })) : [{ label: 'Glavni kontakt', phone: '', is_main: true }]);
    setEditing(true);
  }

  const setRow = (i: number, patch: Partial<Contact>) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const makeMain = (i: number) => setDraft((d) => d.map((x, j) => ({ ...x, is_main: j === i })));

  async function save() {
    if (name.trim().length < 2) return Alert.alert(tr('Upišite naziv tvrtke', 'Enter the company name'));
    const rows = draft.map((x) => ({ ...x, label: x.label.trim(), phone: x.phone.trim() })).filter((x) => x.phone);
    if (rows.some((x) => x.phone.length < 5)) return Alert.alert(tr('Provjerite kontakt brojeve', 'Check the contact numbers'), tr('Svaki broj mora imati barem 5 znakova.', 'Each number must have at least 5 characters.'));
    if (rows.length && !rows.some((x) => x.is_main)) rows[0].is_main = true;
    setSaving(true);
    const { error } = await supabase.from('companies').update({ name: name.trim(), base: base.trim() }).eq('id', c.id);
    let err = error;
    if (!err) {
      // obrisani brojevi
      const keep = rows.filter((x) => x.id).map((x) => x.id!);
      const removed = contacts.filter((x) => x.id && !keep.includes(x.id)).map((x) => x.id!);
      if (removed.length) err = (await supabase.from('company_contacts').delete().in('id', removed)).error;
      // prvo svima makni "glavni" (smije biti samo jedan), pa spremi
      if (!err && keep.length) err = (await supabase.from('company_contacts').update({ is_main: false }).in('id', keep)).error;
      for (const x of rows) {
        if (err) break;
        const row = { company_id: c.id, label: x.label, phone: x.phone, is_main: x.is_main };
        err = x.id
          ? (await supabase.from('company_contacts').update(row).eq('id', x.id)).error
          : (await supabase.from('company_contacts').insert(row)).error;
      }
    }
    setSaving(false);
    if (err) { loadContacts(); return Alert.alert(tr('Greška', 'Error'), errorText(err)); }
    setEditing(false);
    toast(tr('Spremljeno', 'Saved'));
    loadContacts();
    props.onSaved();
  }

  async function saveLogo(path: string | null) {
    const { error } = await supabase.from('companies').update({ logo_path: path }).eq('id', c.id);
    if (error) throw error;
    toast(path ? tr('Logo spremljen', 'Logo saved') : tr('Logo uklonjen', 'Logo removed'));
    props.onSaved();
  }

  return (
    <Screen>
      <Card style={{ borderColor: c.verified ? 'rgba(245,158,11,0.6)' : C.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 }}>
          <PhotoEditor userId={c.owner_id} path={c.logo_path ?? null} name={c.name} size={72} logo save={saveLogo} onPreview={() => setPreview(true)} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 18 }}>{c.name}</Text>
            <View style={{ marginTop: 4 }}><RatingLine company rating={c.rating} count={c.rating_count ?? 0} /></View>
          </View>
        </View>
        <View style={{ marginTop: 6 }}>
          {c.verified ? <HelmVerified label={tr('Verificiran poslodavac', 'Verified employer')} /> : (
            <Text style={{ color: c.registry_ok ? C.green : C.dim, fontSize: 12 }}>
              {c.registry_ok ? tr('Potvrđeno u Sudskom registru · čeka provjeru administratora', 'Confirmed in the Court Register · awaiting administrator review')
                : tr('Čeka verifikaciju – provjerite OIB u Sudskom registru (klik na ime tvrtke gore desno)', 'Awaiting verification – check your OIB in the Court Register (tap the company name at the top right)')}
            </Text>
          )}
        </View>
        <Text style={{ color: C.muted, marginTop: 6, fontSize: 12 }}>
          {tr('Paket:', 'Plan:')} {c.package === 'none' ? tr('besplatni test', 'free trial') : c.package}
        </Text>
      </Card>

      <Section icon="star-outline" title={tr('Ocjene posade', 'Crew ratings')} subtitle={c.rating_count ? `${c.rating_count} ${ocjenaWord(c.rating_count)}` : tr('Nakon završenih poslova', 'After completed jobs')}>
        <RatingsList userId={c.owner_id} company emptyText={tr('Još nemate ocjena. Nakon završenog posla posada vas može ocijeniti (i vi nju).', 'No ratings yet. After a completed job the crew can rate you (and you them).')} />
      </Section>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title>{tr('Podaci o tvrtki', 'Company details')}</Title>
        {!editing ? <Btn title={tr('Uredi profil', 'Edit profile')} icon="pencil-outline" small variant="ghost" onPress={startEdit} /> : null}
      </View>

      {editing ? (
        <Card style={{ borderColor: C.sky }}>
          <Field label={tr('Naziv tvrtke', 'Company name')} value={name} onChangeText={setName} />
          <Field label={tr('Baza / marina', 'Base / marina')} value={base} onChangeText={setBase} />

          <IconText icon="phone-outline" size={11} bold style={{ marginTop: 4, marginBottom: 6 }}>{tr('KONTAKT BROJEVI (najviše 5)', 'CONTACT NUMBERS (max 5)')}</IconText>
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 8 }}>
            {tr('Prihvaćeni kandidat vidi broj odabran za njegov oglas i glavni broj. Nitko ih ne vidi prije prihvaćanja.', 'The accepted candidate sees the number chosen for their job and the main number. Nobody sees them before acceptance.')}
          </Text>
          {draft.map((x, i) => (
            <View key={x.id ?? `n${i}`} style={{ borderWidth: 1, borderColor: x.is_main ? C.sky : C.border, borderRadius: 12, padding: 10, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label={tr('Oznaka', 'Label')} value={x.label} onChangeText={(t) => setRow(i, { label: t })} maxLength={40} placeholder={tr('npr. Baza Trogir', 'e.g. Trogir base')} /></View>
                <View style={{ flex: 1.2 }}><Field label={tr('Broj', 'Number')} value={x.phone} onChangeText={(t) => setRow(i, { phone: t })} keyboardType="phone-pad" maxLength={30} placeholder="098 765 4321" /></View>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {x.is_main
                  ? <IconText icon="star" iconColor={C.sky} color={C.sky} size={12} bold>{tr('Glavni broj', 'Main number')}</IconText>
                  : <Pressable onPress={() => makeMain(i)} hitSlop={6}><IconText icon="star-outline" iconColor={C.muted} size={12}>{tr('Postavi kao glavni', 'Set as main')}</IconText></Pressable>}
                <Pressable onPress={() => setDraft((d) => d.filter((_, j) => j !== i))} hitSlop={6}>
                  <IconText icon="trash-can-outline" iconColor={C.red} color={C.red} size={12}>{tr('Ukloni', 'Remove')}</IconText>
                </Pressable>
              </View>
            </View>
          ))}
          {draft.length < 5 ? (
            <Btn title={tr('Dodaj broj', 'Add number')} icon="plus" small variant="ghost" onPress={() => setDraft((d) => [...d, { label: '', phone: '', is_main: d.length === 0 }])} style={{ alignSelf: 'flex-start', marginBottom: 8 }} />
          ) : null}

          <IconText icon="bank-outline" size={11} bold style={{ marginTop: 6, marginBottom: 6 }}>{tr('OIB I SUDSKI REGISTAR', 'OIB AND COURT REGISTER')}</IconText>
          <RegistryCheck info={c} onChecked={props.onSaved} editable />
          <BtnRow style={{ marginTop: 14 }}>
            <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={() => setEditing(false)} disabled={saving} />
            <Btn title={tr('Spremi', 'Save')} icon="content-save-outline" small variant="green" onPress={save} loading={saving} />
          </BtnRow>
        </Card>
      ) : (
        <Card>
          <InfoRow label={tr('Naziv', 'Name')} value={c.name} />
          <InfoRow label={tr('Baza / marina', 'Base / marina')} value={c.base} />
          <InfoRow label={tr('Flota', 'Fleet')} value={fleetCount ? tr(`${fleetCount} ${fleetCount === 1 ? 'plovilo' : 'plovila'} ukupno`, `${fleetCount} ${fleetCount === 1 ? 'boat' : 'boats'} in total`) : ''} lines={fleet} hint={tr('uređuje se u kartici Flota', 'edited in the Fleet tab')} onPress={props.onOpenFleet} />
          {contacts.length === 0 ? <InfoRow label={tr('Kontakt', 'Contact')} value="" last /> : contacts.map((x, i) => (
            <InfoRow key={x.id} label={`${contactLabel(x.label)}${x.is_main ? tr(' (glavni)', ' (main)') : ''}`} value={x.phone}
              hint={i === 0 ? tr('vidi ga samo prihvaćeni kandidat', 'only the accepted candidate sees it') : undefined} last={i === contacts.length - 1} />
          ))}
        </Card>
      )}

      {/* Sudski registar: klik na ime tvrtke gore desno */}
      {!editing ? <InviteButton role="employer" /> : null}

      {/* Privatnost i račun, Odjava i verzija: profil gore desno (krug s inicijalima) */}
      {/* dodir na logo: profil tvrtke kako ga vidi posada */}
      {preview ? <CompanyProfileModal companyId={c.id} onClose={() => setPreview(false)} /> : null}
    </Screen>
  );
}

// Jedan redak podataka u prikazu (bez mogućnosti slučajne izmjene)
function InfoRow(props: { label: string; value: string; hint?: string; last?: boolean; onPress?: () => void; lines?: { icon: IconName; text: string }[] }) {
  return (
    <Pressable onPress={props.onPress} disabled={!props.onPress} style={{
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 9,
      borderBottomWidth: props.last ? 0 : 1, borderBottomColor: C.border, gap: 12,
    }}>
      <Text style={{ color: C.muted, fontSize: 12 }}>{props.label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Text style={{ color: props.value ? C.text : C.dim, fontWeight: '700', textAlign: 'right' }}>{props.value || tr('nije upisano', 'not entered')}</Text>
        {props.lines?.map((l) => (
          <IconText key={l.text} icon={l.icon} color={C.text} bold size={13} style={{ marginTop: 4 }}>{l.text}</IconText>
        ))}
        {props.hint ? <Text style={{ color: C.dim, fontSize: 10, marginTop: 2 }}>{props.hint}</Text> : null}
      </View>
    </Pressable>
  );
}
