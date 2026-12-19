import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Card, Field, MultiChips, Screen, Section, Title, Toggle, useToast, VerifiedBadge } from '../../components';
import CalendarSection from './CalendarSection';
import { useAuth } from '../../auth';
import { openStored, pickFile, uploadFile } from '../../files';
import { C } from '../../theme';
import { tr } from '../../i18n';
import { asLevels, LangLevel, LangLevelsEditor, levelsToText } from '../../languages';
import { CATEGORIES, errorText } from '../../utils';
import { IconText } from '../../icons';
import InviteButton from '../../invite';
import FeedbackButton from '../../feedback';
import { PhotoEditor } from '../../avatar';
import { WorkerProfileModal } from '../../profileView';
import { RatingLine, RatingsList, ocjenaWord } from '../../ratings';

export default function WorkerProfileScreen(props: { userId: string; refreshKey?: number; onLocationChanged?: () => void }) {
  const { profile, reloadProfile } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ full_name: '', title: '', years: '', languages: '', vessels: '', bio: '', phone: '' });
  const [categories, setCategories] = useState<string[]>([]);
  const [available, setAvailable] = useState(true);
  const [verified, setVerified] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [ratingCount, setRatingCount] = useState(0);
  const [langs, setLangs] = useState<LangLevel[]>([]);
  const [hasLangCol, setHasLangCol] = useState(false);
  const [preview, setPreview] = useState(false);   // "kako me vide drugi"
  const [photo, setPhoto] = useState<string | null>(null);
  const [cvPath, setCvPath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: wp }, { data: pc }, { data: pr }] = await Promise.all([
        supabase.from('worker_profiles').select('*').eq('user_id', props.userId).maybeSingle(),
        supabase.from('private_contacts').select('phone').eq('user_id', props.userId).maybeSingle(),
        supabase.from('profiles').select('avatar_path').eq('id', props.userId).maybeSingle(),
      ]);
      setForm({
        full_name: profile?.full_name ?? '',
        title: wp?.title ?? '',
        years: wp?.experience_years != null ? String(wp.experience_years) : '',
        languages: wp?.languages ?? '',
        vessels: wp?.vessels ?? '',
        bio: wp?.bio ?? '',
        phone: pc?.phone ?? '',
      });
      setCategories(wp?.categories ?? []);
      setLangs(asLevels(wp?.lang_levels));
      setHasLangCol(!!wp && 'lang_levels' in wp);   // prije SQL nadogradnje 16 stupca nema
      setAvailable(wp?.available ?? true);
      setVerified(!!wp?.verified);
      setRating(wp?.rating ?? null);
      setRatingCount(wp?.rating_count ?? 0);
      setPhoto((pr as any)?.avatar_path ?? null);
      setCvPath(wp?.cv_path ?? null);
    })();
  }, [props.userId, profile?.full_name]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const years = form.years.trim() === '' ? null : parseInt(form.years, 10);
    if (years !== null && (isNaN(years) || years < 0 || years > 60)) return Alert.alert(tr('Godine iskustva upišite kao broj od 0 do 60.', 'Enter years of experience as a number from 0 to 60.'));
    setSaving(true);
    try {
      const p1 = await supabase.from('profiles').update({ full_name: form.full_name.trim() }).eq('id', props.userId);
      if (p1.error) throw p1.error;
      const p2 = await supabase.from('worker_profiles').update({
        title: form.title.trim(), experience_years: years,
        // odabrani jezici; stari tekst ostaje dok korisnik ne odabere jezike s popisa
        ...(hasLangCol ? { lang_levels: langs } : {}),
        languages: hasLangCol && langs.length ? levelsToText(langs) : form.languages.trim(),
        vessels: form.vessels.trim(), bio: form.bio.trim(), categories, available,
      }).eq('user_id', props.userId);
      if (p2.error) throw p2.error;
      const p3 = await supabase.from('private_contacts').upsert({ user_id: props.userId, phone: form.phone.trim(), updated_at: new Date().toISOString() });
      if (p3.error) throw p3.error;
      await reloadProfile();
      toast(tr('Profil spremljen', 'Profile saved'));
    } catch (e) {
      Alert.alert(tr('Greška', 'Error'), errorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function uploadCv() {
    try {
      const file = await pickFile(['application/pdf']);
      if (!file) return;
      setUploading(true);
      const path = `${props.userId}/cv.pdf`;
      await uploadFile('cv', path, file);
      const { error } = await supabase.from('worker_profiles').update({ cv_path: path }).eq('user_id', props.userId);
      if (error) throw error;
      setCvPath(path);
      toast(tr('CV učitan. Poslodavci ga vide kad im se prijavite.', 'CV uploaded. Employers see it when you apply.'));
    } catch (e) {
      Alert.alert(tr('CV nije učitan', 'CV not uploaded'), errorText(e));
    } finally {
      setUploading(false);
    }
  }

  async function savePhoto(path: string | null) {
    const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', props.userId);
    if (error) throw error;
    setPhoto(path);
    toast(path ? tr('Fotografija spremljena', 'Photo saved') : tr('Fotografija uklonjena', 'Photo removed'));
  }

  return (
    <Screen>
      <Card style={{ borderColor: verified ? 'rgba(245,158,11,0.6)' : 'rgba(56,189,248,0.4)', alignItems: 'center' }}>
        <PhotoEditor userId={props.userId} path={photo} name={form.full_name} size={96} save={savePhoto} onPreview={() => setPreview(true)} />
        <Text style={{ color: C.text, fontWeight: '900', fontSize: 19, marginTop: 8, textAlign: 'center' }}>{form.full_name || tr('Moj profil', 'My profile')}</Text>
        <Text style={{ color: C.amberLight, fontWeight: '700', marginTop: 2, textAlign: 'center' }}>{form.title || tr('Dodajte svoje zanimanje', 'Add your occupation')}</Text>
        <View style={{ marginTop: 8, alignItems: 'center' }}>
          {verified ? <VerifiedBadge /> : (
            <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center' }}>{tr('Značku „Verificiran” dobivate kad administrator odobri vaše dokumente (kartica „Dokumenti”).', 'You get the “Verified” badge once the administrator approves your documents (“Documents” tab).')}</Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 }}>
          <RatingLine rating={rating} count={ratingCount} />
          <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Iskustvo:', 'Experience:')} {form.years ? tr(`${form.years} god.`, `${form.years} yrs`) : '-'}</Text>
        </View>
      </Card>
      {/* dodir na fotografiju: profil kako ga vidi poslodavac */}
      <WorkerProfileModal onClose={() => setPreview(false)} worker={preview ? {
        id: props.userId, name: form.full_name || tr('Moj profil', 'My profile'), photo, title: form.title, verified,
        experience_years: form.years ? Number(form.years) : null, languages: langs.length ? '' : form.languages, lang_levels: langs, vessels: form.vessels,
        bio: form.bio, categories, rating, rating_count: ratingCount,
      } : null} />

      <Section icon="star-outline" title={tr('Ocjene poslodavaca', 'Employer ratings')} subtitle={ratingCount ? `${ratingCount} ${ocjenaWord(ratingCount)}` : tr('Nakon završenih poslova', 'After completed jobs')}>
        <RatingsList userId={props.userId} emptyText={tr('Još nemate ocjena. Nakon završenog posla poslodavac vas može ocijeniti (i vi njega).', 'No ratings yet. After a completed job the employer can rate you (and you them).')} />
      </Section>

      <Title>{tr('Životopis (CV)', 'CV')}</Title>
      <Card>
        <IconText icon={cvPath ? 'file-check-outline' : 'file-outline'} iconColor={cvPath ? C.green : C.dim} color={cvPath ? C.green : C.dim} size={14} style={{ marginBottom: 8 }}>{cvPath ? tr('CV je učitan', 'CV uploaded') : tr('CV još nije učitan', 'No CV uploaded yet')}</IconText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn title={cvPath ? tr('Zamijeni CV (PDF)', 'Replace CV (PDF)') : tr('Učitaj CV (PDF)', 'Upload CV (PDF)')} small onPress={uploadCv} loading={uploading} />
          {cvPath ? <Btn title={tr('Pogledaj', 'View')} small variant="ghost" onPress={() => openStored('cv', cvPath).catch((e) => Alert.alert(tr('Greška', 'Error'), errorText(e)))} /> : null}
        </View>
      </Card>

      <Section icon="account-outline" title={tr('Osobni podaci', 'Personal details')} subtitle={tr('Zanimanja, iskustvo, jezici, kontakt', 'Occupations, experience, languages, contact')}>
        <Toggle label={tr('Dostupan sam za posao (primam obavijesti)', 'I am available for work (I receive notifications)')} value={available} onChange={setAvailable} />
        <MultiChips
          label={tr('Zanimanja za koja primam obavijesti (prazno = sva)', 'Occupations I get notified about (empty = all)')}
          options={CATEGORIES.map((c) => ({ value: c.id, label: c.name }))}
          values={categories}
          onChange={setCategories}
        />
        <Field label={tr('Ime i prezime', 'Full name')} value={form.full_name} onChangeText={set('full_name')} />
        <Field label={tr('Zanimanje / titula', 'Occupation / title')} value={form.title} onChangeText={set('title')} placeholder={tr('npr. Skiper na katamaranima', 'e.g. Catamaran skipper')} />
        <Field label={tr('Godine iskustva', 'Years of experience')} value={form.years} onChangeText={set('years')} keyboardType="number-pad" maxLength={2} placeholder={tr('npr. 6', 'e.g. 6')} />
        {hasLangCol
          ? <LangLevelsEditor value={langs} onChange={setLangs} legacy={form.languages} />
          : <Field label={tr('Strani jezici', 'Languages')} value={form.languages} onChangeText={set('languages')} placeholder={tr('npr. engleski C1, talijanski B2', 'e.g. English C1, Italian B2')} />}
        <Field label={tr('Brodovi i flote', 'Boats and fleets')} value={form.vessels} onChangeText={set('vessels')} placeholder={tr('npr. Lagoon 450, Bavaria C45', 'e.g. Lagoon 450, Bavaria C45')} />
        <Field label={tr('O meni', 'About me')} value={form.bio} onChangeText={set('bio')} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />

        <Title>{tr('Kontakt', 'Contact')}</Title>
        <Field label={tr('Broj mobitela (vidi ga samo poslodavac koji vas prihvati)', 'Mobile number (only the employer who accepts you sees it)')} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder={tr('npr. 091 123 4567', 'e.g. +385 91 123 4567')} />

        <Btn title={tr('Spremi podatke', 'Save details')} variant="green" onPress={save} loading={saving} />
      </Section>

      <Section icon="calendar-month-outline" title={tr('Moj kalendar', 'My calendar')} subtitle={tr('Zauzeti i slobodni termini', 'Busy and free dates')}>
        <CalendarSection userId={props.userId} refreshKey={props.refreshKey} />
      </Section>

      <InviteButton role="worker" />
      <FeedbackButton />

      {/* Privatnost i račun, Odjava i verzija: profil gore desno (krug s inicijalima) */}
    </Screen>
  );
}
