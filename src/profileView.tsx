// KRATKI PROFILI (v2.32)
//  - poslodavac dodirom na kandidata vidi profil posade (fotografija, iskustvo, jezici, ocjene)
//  - posada dodirom na logo tvrtke (oglas, prijave) vidi profil poslodavca (logo, verifikacija, baza, ocjene)
import { TranslatableText } from './translate';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from './ui';
import { Icon, IconText } from './icons';
import { C } from './theme';
import { supabase } from './supabase';
import { Avatar } from './avatar';
import { RatingLine, RatingsList } from './ratings';
import { HelmVerified, VerifiedBadge } from './components';
import { CATEGORIES } from './utils';
import { tr } from './i18n';
import { LangChips, LangLevel } from './languages';
import { BlockButton } from './blocks';

export type WorkerBrief = {
  id: string;
  name: string;
  photo?: string | null;
  title?: string | null;
  verified?: boolean;
  experience_years?: number | null;
  languages?: string | null;
  lang_levels?: LangLevel[] | null;
  vessels?: string | null;
  bio?: string | null;
  categories?: string[] | null;
  rating?: number | null;
  rating_count?: number | null;
  quit_count?: number | null;
};

const MONTHS = ['siječnja', 'veljače', 'ožujka', 'travnja', 'svibnja', 'lipnja', 'srpnja', 'kolovoza', 'rujna', 'listopada', 'studenog', 'prosinca'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function since(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return tr(`Na NautiStaffu od ${MONTHS[d.getMonth()]} ${d.getFullYear()}.`, `On NautiStaff since ${MONTHS_EN[d.getMonth()]} ${d.getFullYear()}`);
}

// kratki profil posade po ID-u (npr. dodir na sliku u ocjeni)
export async function loadWorkerBrief(id: string): Promise<WorkerBrief | null> {
  const { data } = await supabase.from('profiles')
    .select('id, full_name, avatar_path, worker_profiles(title, verified, experience_years, languages, lang_levels, vessels, bio, categories, rating, rating_count, quit_count)')
    .eq('id', id).maybeSingle();
  if (!data) return null;
  const d = data as any;
  const wp = Array.isArray(d.worker_profiles) ? d.worker_profiles[0] : d.worker_profiles;
  return { id: d.id, name: d.full_name || tr('Bivši korisnik', 'Former user'), photo: d.avatar_path ?? null, ...(wp ?? {}) };
}

// zajednički okvir prozora
function Sheet(props: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 14 }}>
        <View style={{ width: '100%', maxWidth: 560, maxHeight: '92%', alignSelf: 'center', backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border }}>
          <Pressable onPress={props.onClose} hitSlop={12} style={{ position: 'absolute', top: 12, right: 12, zIndex: 2 }} accessibilityLabel={tr('Zatvori', 'Close')}>
            <Icon name="close" size={24} color={C.muted} />
          </Pressable>
          <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 22 }}>{props.children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Heading(props: { text: string }) {
  return <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 18, marginBottom: 6 }}>{props.text}</Text>;
}

// ---------------- PROFIL POSADE (gleda poslodavac) ----------------
export function WorkerProfileModal(props: { worker: WorkerBrief | null; onClose: () => void }) {
  const w = props.worker;
  const cats = (w?.categories ?? []).map((id) => CATEGORIES.find((c) => c.id === id)?.name).filter(Boolean) as string[];
  return (
    <Sheet visible={!!w} onClose={props.onClose}>
      {w ? (
        <>
          <View style={{ alignItems: 'center' }}>
            <Avatar path={w.photo} name={w.name} size={104} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 19, textAlign: 'center' }}>{w.name}</Text>
              {w.verified ? <VerifiedBadge small /> : null}
            </View>
            <Text style={{ color: C.muted, marginTop: 2, textAlign: 'center' }}>
              {w.title || tr('Profil nije ispunjen', 'Profile not filled in')}
              {w.experience_years != null ? tr(` · ${w.experience_years} god. iskustva`, ` · ${w.experience_years} yrs experience`) : ''}
            </Text>
            <View style={{ marginTop: 6 }}>
              <RatingLine rating={w.rating} count={w.rating_count ?? 0} size={13} />
            </View>
          </View>

          <View style={{ marginTop: 14, gap: 4 }}>
            {cats.length ? <IconText icon="briefcase-outline" size={13}>{cats.join(', ')}</IconText> : null}
            {w.lang_levels?.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <Icon name="web" size={16} color={C.sky} style={{ marginTop: 4 }} />
                <View style={{ flex: 1 }}><LangChips list={w.lang_levels} /></View>
              </View>
            ) : w.languages ? <IconText icon="web" size={13}>{w.languages}</IconText> : null}
            {w.vessels ? <IconText icon="sail-boat" size={13}>{w.vessels}</IconText> : null}
            {w.quit_count ? (
              <IconText icon="alert-outline" iconColor={C.amberLight} color={C.amberLight} size={13} bold>
                {tr('Odustao od prihvaćenog posla:', 'Withdrew from an accepted job:')} {w.quit_count}×
              </IconText>
            ) : null}
          </View>
          {w.bio ? (
            <>
              <Heading text={tr('O MENI', 'ABOUT ME')} />
              <TranslatableText text={w.bio} style={{ color: C.text, lineHeight: 21 }} />
            </>
          ) : null}

          <Heading text={tr('OCJENE POSLODAVACA', 'EMPLOYER RATINGS')} />
          <RatingsList userId={w.id} emptyText={tr('Još nema ocjena – nova posada.', 'No ratings yet – new crew.')} />
          <BlockButton userId={w.id} name={w.name} onBlocked={props.onClose} />
        </>
      ) : null}
    </Sheet>
  );
}

// ---------------- PROFIL POSLODAVCA (gleda posada) ----------------
type CompanyInfo = {
  id: string; owner_id: string; name: string; base?: string | null; verified?: boolean; registry_ok?: boolean;
  logo_path?: string | null; rating?: number | null; rating_count?: number | null; created_at?: string | null;
};

export function CompanyProfileModal(props: { companyId: string | null; onClose: () => void }) {
  const [c, setC] = useState<CompanyInfo | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!props.companyId) return;
    let live = true;
    setC(null); setErr(false);
    supabase.from('companies').select('*').eq('id', props.companyId).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      if (error || !data) setErr(true); else setC(data as CompanyInfo);
    });
    return () => { live = false; };
  }, [props.companyId]);

  return (
    <Sheet visible={!!props.companyId} onClose={props.onClose}>
      {err ? <Text style={{ color: C.dim, marginVertical: 20, textAlign: 'center' }}>{tr('Profil poslodavca trenutno nije dostupan.', 'The employer profile is not available right now.')}</Text>
        : !c ? <Text style={{ color: C.dim, marginVertical: 20, textAlign: 'center' }}>{tr('Učitavanje…', 'Loading…')}</Text>
        : (
          <>
            <View style={{ alignItems: 'center' }}>
              <Avatar path={c.logo_path} name={c.name} size={104} logo />
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 19, marginTop: 10, textAlign: 'center' }}>{c.name}</Text>
              <View style={{ marginTop: 4 }}>
                {c.verified
                  ? <HelmVerified size={13} />
                  : c.registry_ok
                  ? <IconText icon="bank-outline" iconColor={C.green} color={C.green} size={13} bold>{tr('Provjereno u sudskom registru', 'Checked in the Court Register')}</IconText>
                  : <Text style={{ color: C.dim, fontSize: 13 }}>{tr('Neverificiran poslodavac', 'Unverified employer')}</Text>}
              </View>
              <View style={{ marginTop: 6 }}>
                <RatingLine company rating={c.rating} count={c.rating_count ?? 0} size={13} />
              </View>
            </View>
            <View style={{ marginTop: 14, gap: 4 }}>
              {c.base ? <IconText icon="map-marker-outline" size={13}>{c.base}</IconText> : null}
              {since(c.created_at) ? <IconText icon="calendar-month-outline" size={13}>{since(c.created_at)}</IconText> : null}
            </View>
            <Heading text={tr('OCJENE POSADE', 'CREW RATINGS')} />
            <RatingsList userId={c.owner_id} company emptyText={tr('Ovaj poslodavac još nema ocjena.', 'This employer has no ratings yet.')} />
            <BlockButton userId={c.owner_id} name={c.name} company onBlocked={props.onClose} />
          </>
        )}
    </Sheet>
  );
}

// Logo tvrtke koji otvara profil poslodavca
export function CompanyLogoButton(props: { companyId?: string | null; logo?: string | null; name?: string | null; size?: number }) {
  const [open, setOpen] = useState(false);
  const logo = <Avatar path={props.logo} name={props.name} size={props.size ?? 44} logo />;
  if (!props.companyId) return logo;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityLabel={`${tr('Profil poslodavca', 'Employer profile')} ${props.name ?? ''}`}>
        {logo}
      </Pressable>
      {open ? <CompanyProfileModal companyId={props.companyId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
