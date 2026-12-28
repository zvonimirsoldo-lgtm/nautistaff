import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { Badge, Btn, Card, CondRow, HelmVerified, LongText } from '../components';
import { asReqs, JobLangBox, LangLevel } from '../languages';
import { jobVesselText, jobVesselType, vesselTypeLabel } from '../vessel';
import { Icon, IconName, IconText } from '../icons';
import { C } from '../theme';
import { getLang, tr } from '../i18n';
import { daysLabel, formatCountdown, formatPay, formatRange, jobPeriodText, parseTs } from '../utils';
import { CompanyLogoButton } from '../profileView';
import { useTranslate } from '../translate';
import { MIN_RATINGS, RatingLine } from '../ratings';

export type FeedJob = {
  id: string;
  company_id?: string | null;
  company_name: string;
  company_verified: boolean;
  company_rating: number | null;
  company_logo?: string | null;
  company_rating_count?: number | null;
  company_registry: boolean;
  category: string;
  title: string;
  vessel: string;
  location_name: string;
  start_at: string;
  end_at: string | null;
  duration: string;
  licence: string;
  spots: number;
  filled: number;
  pay_amount: number;
  pay_unit: string;
  tips: boolean;
  is_live: boolean;
  is_vip: boolean;
  expires_at: string;
  distance_km: number | null;
  my_application_status: string | null;
  conflict: string | null;   // opis preklapanja sa zauzetim terminom, ili null
  job_status: 'active' | 'filled' | 'closed';
  closed_at: string | null;
  vessel_type: string | null;
  vessel_length: number | null;
  vessel_guests: number | null;
  crew_cabin: string | null;
  food: string | null;
  contract?: string | null;
  contract_months?: number | null;
  notes?: string | null;
  lang_req?: unknown;
  food_allowance: number | null;
};

export default function JobCard(props: {
  job: FeedJob; now: number; applying: boolean; onApply: () => void; onReport?: () => void;
  preview?: boolean; // admin pregled: bez gumba za prijavu
  myLangs?: LangLevel[] | null;   // jezici posade (usporedba s traženim)
  highlight?: boolean;   // otvoreno dodirom na obavijest
}) {
  const j = props.job;
  const left = parseTs(j.expires_at) - props.now;
  const urgent = left < 15 * 60 * 1000;
  const soon = left < 24 * 3600 * 1000;
  const st = j.my_application_status;
  const busy = !!j.conflict && st !== 'pending' && st !== 'accepted' && st !== 'quit';
  const isFilled = j.job_status === 'filled';

  const frame = props.highlight ? { borderColor: C.sky, borderWidth: 2 }
    : isFilled ? { opacity: 0.55 }
    : j.is_vip ? { borderColor: C.amber, borderWidth: 2 }
    : j.is_live ? { borderColor: 'rgba(56,189,248,0.45)' } : {};

  return (
    <Card style={frame}>
      {/* 1. oznaka oglasa + CIJENA odmah na vrhu */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', rowGap: 6 }}>
        <View style={{ marginRight: 8 }}>
          {isFilled
            ? <Badge text={tr('Popunjeno', 'Position filled')} icon="anchor" color={C.sky} />
            : j.is_vip
            ? <Badge text={tr('VIP partner', 'VIP partner')} icon="crown-outline" color="#02142b" bg={C.amber} />
            : j.is_live ? <Badge text={tr('LIVE · HITNO', 'LIVE · URGENT')} icon="lightning-bolt" color={C.red} /> : <Badge text={tr('Oglas', 'Job')} color={C.muted} />}
        </View>
        <View style={{ alignItems: 'flex-end', flexGrow: 1 }}>
          <Text style={{ color: C.green, fontWeight: '800', fontSize: 18, textAlign: 'right' }}>{formatPay(j.pay_amount, j.pay_unit)}</Text>
          {j.tips ? <Text style={{ color: C.dim, fontSize: 11 }}>{tr('+ napojnice', '+ tips')}</Text> : null}
        </View>
      </View>

      <JobInfo job={j} myLangs={props.myLangs} />

      {/* 4. preklapanje termina: suptilno narančasto upozorenje umjesto crvene barijere */}
      {busy ? (
        <View style={{ marginTop: 10, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(251,146,60,0.08)', borderLeftWidth: 3, borderLeftColor: C.orange }}>
          <IconText icon="alert-outline" iconColor={C.orange} color={C.orange} size={12} bold>{tr('Preklapa se s:', 'Overlaps with:')} {j.conflict}</IconText>
        </View>
      ) : null}

      {isFilled ? (
        <Text style={{ color: C.sky, fontSize: 12, marginTop: 10 }}>
          {tr('Posada je pronađena', 'Crew found')}{j.closed_at ? tr(` prije ${agoText(props.now - parseTs(j.closed_at))}`, ` ${agoText(props.now - parseTs(j.closed_at))} ago`) : ''}. {tr('Prijave su zatvorene.', 'Applications are closed.')}
        </Text>
      ) : null}

      {/* 5. dno: diskretno odbrojavanje + glavna radnja */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
        {!isFilled ? (
          <IconText
            icon="timer-sand" size={12} style={{ flexShrink: 1, marginRight: 8 }}
            iconColor={urgent ? C.red : soon ? C.amberLight : C.muted}
            color={urgent ? C.red : soon ? C.amberLight : C.muted} bold={urgent || soon}
          >
            {tr('Istječe za', 'Expires in')} {shortCountdown(left)}
          </IconText>
        ) : <View />}
        {props.preview ? (
            <Text style={{ color: j.job_status === 'active' ? C.green : C.dim, fontWeight: '700' }}>
              {j.job_status === 'active' ? tr('Aktivan', 'Active') : j.job_status === 'filled' ? tr('Popunjen', 'Position filled') : tr('Zatvoren', 'Closed')}
            </Text>
          )
          : st === 'pending' ? <IconText icon="send-check-outline" color={C.sky} bold>{tr('Prijava poslana', 'Application sent')}</IconText>
          : st === 'accepted' ? <IconText icon="check-circle-outline" iconColor={C.green} color={C.green} bold>{tr('Prihvaćeni ste!', 'You are accepted!')}</IconText>
          : st === 'rejected' ? <Text style={{ color: C.dim, fontWeight: '600' }}>{tr('Nije odabrano', 'Not selected')}</Text>
          : st === 'quit' ? <Text style={{ color: C.dim, fontWeight: '600' }}>{tr('Odustali ste', 'You withdrew')}</Text>
          : isFilled ? <Text style={{ color: C.dim, fontWeight: '600' }}>{tr('Popunjeno', 'Position filled')}</Text>
          : busy ? (
            <Btn
              title={tr('Zauzeto', 'Busy')} icon="lock-outline" small variant="ghost"
              onPress={() => Alert.alert(tr('Termin je zauzet', 'Dates are taken'), tr(`Ovaj posao se vremenski preklapa s ${j.conflict}. Prijava nije moguća.`, `This job overlaps with ${j.conflict}. You cannot apply.`))}
            />
          )
          : <Btn title={tr('Prijavi se →', 'Apply →')} small variant={j.is_vip ? 'gold' : 'primary'} loading={props.applying} onPress={props.onApply} />}
      </View>
      {props.onReport ? (
        <Pressable onPress={props.onReport} hitSlop={8} style={{ marginTop: 8, alignSelf: 'flex-end' }}>
          <IconText icon="flag-outline" iconColor={C.dim} color={C.dim} size={11}>{tr('Prijavi oglas', 'Report job')}</IconText>
        </Pressable>
      ) : null}
    </Card>
  );
}

// naslov, poslodavac i svi podaci oglasa – isto u Ponudama i u Mojim prijavama
export type JobInfoData = Pick<FeedJob, 'company_name' | 'company_verified' | 'company_registry' | 'title' | 'vessel' | 'location_name' |
  'start_at' | 'end_at' | 'duration' | 'licence' | 'spots' | 'filled' | 'is_vip' | 'job_status' | 'vessel_type' | 'vessel_length' |
  'vessel_guests' | 'crew_cabin' | 'food' | 'food_allowance'> &
  Partial<Pick<FeedJob, 'company_id' | 'company_logo' | 'company_rating' | 'company_rating_count' | 'distance_km' | 'contract' | 'contract_months' | 'notes' | 'lang_req'>>;

export function JobInfo(props: { job: JobInfoData; hideSpots?: boolean; myLangs?: LangLevel[] | null }) {
  const j = props.job;
  // gumb Prevedi: naslov, licence i opis (upisuje ih poslodavac)
  const T = useTranslate([j.title, j.licence, j.notes]);
  const [tTitle, tLicence, tNotes] = T.out;
  const spotsLeft = j.spots - j.filled;
  const spotsText = spotsLeft <= 0 || j.job_status === 'filled' ? `${tr('Popunjeno', 'Position filled')} ${j.filled}/${j.spots}` : `${spotsLeft} ${spotsLeft === 1 ? tr('mjesto', 'spot') : tr('mjesta', 'spots')}`;
  const reqText = [props.hideSpots ? '' : spotsText, tLicence || ''].filter(Boolean).join('  ·  ');
  return (
    <>
    {/* 2. naslov i poslodavac (logo tvrtke + ocjena posade) */}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
      <CompanyLogoButton companyId={j.company_id} logo={j.company_logo} name={j.company_name} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, lineHeight: 24 }}>{tTitle}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 1, gap: 8 }}>
          <Text style={{ color: j.is_vip ? C.amberLight : C.sky, fontWeight: '600', fontSize: 13 }}>{j.company_name}</Text>
          {j.company_verified
            ? <HelmVerified size={12} />
            : j.company_registry
            ? <IconText icon="bank-outline" iconColor={C.green} color={C.green} size={12} bold>{tr('Sudski registar', 'Court Register')}</IconText>
            : <Text style={{ color: C.dim, fontSize: 12 }}>{tr('neverificiran', 'unverified')}</Text>}
        </View>
        {(j.company_rating_count ?? 0) >= MIN_RATINGS ? (
          <View style={{ marginTop: 2 }}><RatingLine company rating={j.company_rating} count={j.company_rating_count} size={12} /></View>
        ) : null}
      </View>
    </View>

    {/* 3. sažeti meta-podaci u dva-tri prohodna reda */}
    <View style={{ marginTop: 10, gap: 4 }}>
      {jobVesselText(j) ? <Meta icon={vesselTypeLabel(jobVesselType(j.vessel_type, j.vessel))?.icon ?? 'boat:sailboat'} text={jobVesselText(j)} /> : null}
      <Meta icon="map-marker-outline" text={`${j.location_name}${j.distance_km != null ? `  ·  ${Math.round(j.distance_km)} km` : ''}`} />
      {j.contract ? <Meta icon="office-building-marker-outline" text={tr('Rad u bazi', 'Base job')} /> : null}
      <Meta icon="calendar-month-outline" text={j.contract ? jobPeriodText(j) : `${formatRange(j.start_at, j.end_at)}${j.duration ? `  ·  ${durationText(j.duration)}` : ''}`} />
      {reqText ? <Meta icon={props.hideSpots ? 'card-account-details-outline' : 'account-group-outline'} text={reqText} /> : null}
    </View>

    {/* uvjeti za posadu (smještaj, prehrana) */}
    <CondRow cabin={j.crew_cabin} food={j.food} allowance={j.food_allowance} />
    <JobLangBox req={asReqs(j.lang_req)} mine={props.myLangs} />
    {/* posao u bazi: napomena / opis posla */}
    {j.notes ? <View style={{ marginTop: 10 }}><LongText text={tNotes} style={{ color: C.muted, fontSize: 13, lineHeight: 19 }} /></View> : null}
    {T.button}
    </>
  );
}

// trajanje je spremljeno kao hrvatski tekst ("7 dana") -> na engleskom "7 days"
function durationText(d: string): string {
  const t = d.trim();
  const m = /^(\d+)\s*dan/.exec(t);
  if (m) return daysLabel(Number(m[1]));
  const mo = /^(\d+)\s*mj\.?$/.exec(t);
  if (mo) return tr(t, `${mo[1]} mo.`);
  return t === 'neodređeno' ? tr(t, 'permanent') : t;
}

function Meta(props: { icon: IconName; text: string }) {
  return <IconText icon={props.icon}>{props.text}</IconText>;
}

// kratko odbrojavanje: "13 d 22 h" dok je daleko, sekunde tek zadnji dan
function shortCountdown(ms: number): string {
  if (ms >= 86400000) {
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    return `${d} d ${h} h`;
  }
  return formatCountdown(ms);
}

function agoText(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (getLang() === 'en') return h === 1 ? '1 hour' : `${h} hours`;
  return h === 1 ? '1 sat' : h < 5 ? `${h} sata` : `${h} sati`;
}
