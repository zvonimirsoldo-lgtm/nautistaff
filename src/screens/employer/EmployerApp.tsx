import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { IconName, IconText } from '../../icons';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Card, Field, Screen, TabBar, Title, useToast, BtnRow } from '../../components';
import { C } from '../../theme';
import { errorText } from '../../utils';
import { RegistryCheck, RegistryInfo } from '../../registry';
import CompanySetupScreen from './CompanySetupScreen';
import MyJobsScreen from './MyJobsScreen';
import PostJobScreen, { RepostData } from './PostJobScreen';
import FleetScreen, { loadVessels } from './FleetScreen';
import { fleetLines } from '../../vessel';
import { HelmVerified } from '../../components';
import InviteButton from '../../invite';
import FeedbackButton from '../../feedback';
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
  const [repost, setRepost] = useState<{ data: RepostData; n: number } | null>(null);
  const [preVessel, setPreVessel] = useState<{ id: string; n: number } | null>(null);   // "+ Oglas" iz tablice flote (web)
  const toast = useToast();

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
          toast('Novi kandidat se prijavio na vaš oglas!');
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
            companyId={company.id}
            companyName={company.name}
            refreshKey={refreshKey}
            onRepost={(data) => { setPreVessel(null); setRepost((r) => ({ data, n: (r?.n ?? 0) + 1 })); setTab('post'); }}
          />
        )}
        {tab === 'post' && (
          <PostJobScreen
            key={repost ? `repost-${repost.n}` : preVessel ? `vessel-${preVessel.n}` : 'new'}
            companyId={company.id}
            prefill={repost?.data ?? null}
            vesselId={preVessel?.id ?? null}
            onPosted={() => { toast('Ponuda objavljena. Posada je vidi odmah.'); setRepost(null); setPreVessel(null); setTab('jobs'); setRefreshKey((k) => k + 1); }}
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
          { id: 'jobs', label: 'Oglasi', icon: 'radar', badge: news },
          { id: 'post', label: 'Objava', icon: 'plus', center: 'gold' },
          { id: 'fleet', label: 'Flota', icon: 'sail-boat' },
          { id: 'company', label: 'Tvrtka', icon: 'ship-wheel' },
        ]}
        active={tab}
        onChange={(t) => { setTab(t); if (t === 'jobs') setNews(0); if (t === 'post') { setRepost(null); setPreVessel(null); } }}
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
    if (name.trim().length < 2) return Alert.alert('Upišite naziv tvrtke');
    const rows = draft.map((x) => ({ ...x, label: x.label.trim(), phone: x.phone.trim() })).filter((x) => x.phone);
    if (rows.some((x) => x.phone.length < 5)) return Alert.alert('Provjerite kontakt brojeve', 'Svaki broj mora imati barem 5 znakova.');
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
    if (err) { loadContacts(); return Alert.alert('Greška', errorText(err)); }
    setEditing(false);
    toast('Spremljeno');
    loadContacts();
    props.onSaved();
  }

  async function saveLogo(path: string | null) {
    const { error } = await supabase.from('companies').update({ logo_path: path }).eq('id', c.id);
    if (error) throw error;
    toast(path ? 'Logo spremljen' : 'Logo uklonjen');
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
          {c.verified ? <HelmVerified label="Verificiran poslodavac" /> : (
            <Text style={{ color: c.registry_ok ? C.green : C.dim, fontSize: 12 }}>
              {c.registry_ok ? 'Potvrđeno u Sudskom registru · čeka provjeru administratora'
                : 'Čeka verifikaciju – provjerite OIB u Sudskom registru (klik na ime tvrtke gore desno)'}
            </Text>
          )}
        </View>
        <Text style={{ color: C.muted, marginTop: 6, fontSize: 12 }}>
          Paket: {c.package === 'none' ? 'besplatni test' : c.package}
        </Text>
      </Card>

      <Section icon="star-outline" title="Ocjene posade" subtitle={c.rating_count ? `${c.rating_count} ${ocjenaWord(c.rating_count)}` : 'Nakon završenih poslova'}>
        <RatingsList userId={c.owner_id} company emptyText="Još nemate ocjena. Nakon završenog posla posada vas može ocijeniti (i vi nju)." />
      </Section>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title>Podaci o tvrtki</Title>
        {!editing ? <Btn title="Uredi profil" icon="pencil-outline" small variant="ghost" onPress={startEdit} /> : null}
      </View>

      {editing ? (
        <Card style={{ borderColor: C.sky }}>
          <Field label="Naziv tvrtke" value={name} onChangeText={setName} />
          <Field label="Baza / marina" value={base} onChangeText={setBase} />

          <IconText icon="phone-outline" size={11} bold style={{ marginTop: 4, marginBottom: 6 }}>KONTAKT BROJEVI (najviše 5)</IconText>
          <Text style={{ color: C.dim, fontSize: 11, marginBottom: 8 }}>
            Prihvaćeni kandidat vidi broj odabran za njegov oglas i glavni broj. Nitko ih ne vidi prije prihvaćanja.
          </Text>
          {draft.map((x, i) => (
            <View key={x.id ?? `n${i}`} style={{ borderWidth: 1, borderColor: x.is_main ? C.sky : C.border, borderRadius: 12, padding: 10, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Oznaka" value={x.label} onChangeText={(t) => setRow(i, { label: t })} maxLength={40} placeholder="npr. Baza Trogir" /></View>
                <View style={{ flex: 1.2 }}><Field label="Broj" value={x.phone} onChangeText={(t) => setRow(i, { phone: t })} keyboardType="phone-pad" maxLength={30} placeholder="098 765 4321" /></View>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {x.is_main
                  ? <IconText icon="star" iconColor={C.sky} color={C.sky} size={12} bold>Glavni broj</IconText>
                  : <Pressable onPress={() => makeMain(i)} hitSlop={6}><IconText icon="star-outline" iconColor={C.muted} size={12}>Postavi kao glavni</IconText></Pressable>}
                <Pressable onPress={() => setDraft((d) => d.filter((_, j) => j !== i))} hitSlop={6}>
                  <IconText icon="trash-can-outline" iconColor={C.red} color={C.red} size={12}>Ukloni</IconText>
                </Pressable>
              </View>
            </View>
          ))}
          {draft.length < 5 ? (
            <Btn title="Dodaj broj" icon="plus" small variant="ghost" onPress={() => setDraft((d) => [...d, { label: '', phone: '', is_main: d.length === 0 }])} style={{ alignSelf: 'flex-start', marginBottom: 8 }} />
          ) : null}

          <IconText icon="bank-outline" size={11} bold style={{ marginTop: 6, marginBottom: 6 }}>OIB I SUDSKI REGISTAR</IconText>
          <RegistryCheck info={c} onChecked={props.onSaved} editable />
          <BtnRow style={{ marginTop: 14 }}>
            <Btn title="Odustani" small variant="ghost" onPress={() => setEditing(false)} disabled={saving} />
            <Btn title="Spremi" icon="content-save-outline" small variant="green" onPress={save} loading={saving} />
          </BtnRow>
        </Card>
      ) : (
        <Card>
          <InfoRow label="Naziv" value={c.name} />
          <InfoRow label="Baza / marina" value={c.base} />
          <InfoRow label="Flota" value={fleetCount ? `${fleetCount} ${fleetCount === 1 ? 'plovilo' : 'plovila'} ukupno` : ''} lines={fleet} hint="uređuje se u kartici Flota" onPress={props.onOpenFleet} />
          {contacts.length === 0 ? <InfoRow label="Kontakt" value="" last /> : contacts.map((x, i) => (
            <InfoRow key={x.id} label={`${x.label || 'Kontakt'}${x.is_main ? ' (glavni)' : ''}`} value={x.phone}
              hint={i === 0 ? 'vidi ga samo prihvaćeni kandidat' : undefined} last={i === contacts.length - 1} />
          ))}
        </Card>
      )}

      {/* Sudski registar: klik na ime tvrtke gore desno */}
      {!editing ? <InviteButton role="employer" /> : null}
      {!editing ? <FeedbackButton /> : null}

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
        <Text style={{ color: props.value ? C.text : C.dim, fontWeight: '700', textAlign: 'right' }}>{props.value || 'nije upisano'}</Text>
        {props.lines?.map((l) => (
          <IconText key={l.text} icon={l.icon} color={C.text} bold size={13} style={{ marginTop: 4 }}>{l.text}</IconText>
        ))}
        {props.hint ? <Text style={{ color: C.dim, fontSize: 10, marginTop: 2 }}>{props.hint}</Text> : null}
      </View>
    </Pressable>
  );
}
