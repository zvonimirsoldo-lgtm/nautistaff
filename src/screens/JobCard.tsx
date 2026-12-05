import React from 'react';
import { View } from 'react-native';
import { Text } from '../ui';
import { Alert } from '../alert';
import { Badge, Btn, Card, CondRow, HelmVerified } from '../components';
import { vesselLine, vesselTypeLabel } from '../vessel';
import { C } from '../theme';
import { formatCountdown, formatPay, formatRange, parseTs } from '../utils';

export type FeedJob = {
  id: string;
  company_name: string;
  company_verified: boolean;
  company_rating: number | null;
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
  food_allowance: number | null;
};

export default function JobCard(props: {
  job: FeedJob; now: number; applying: boolean; onApply: () => void; onReport?: () => void;
}) {
  const j = props.job;
  const left = parseTs(j.expires_at) - props.now;
  const urgent = left < 15 * 60 * 1000;
  const soon = left < 24 * 3600 * 1000;
  const spotsLeft = j.spots - j.filled;
  const st = j.my_application_status;
  const busy = !!j.conflict && st !== 'pending' && st !== 'accepted' && st !== 'quit';
  const isFilled = j.job_status === 'filled';

  const frame = isFilled ? { opacity: 0.55 }
    : j.is_vip ? { borderColor: C.amber, borderWidth: 2 }
    : j.is_live ? { borderColor: 'rgba(56,189,248,0.45)' } : {};

  return (
    <Card style={frame}>
      {/* 1. oznaka oglasa + CIJENA odmah na vrhu */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flexShrink: 1, marginRight: 8 }}>
          {isFilled
            ? <Badge text="✔ Popunjeno" color={C.sky} />
            : j.is_vip
            ? <Badge text="👑 VIP partner" color={C.bg} bg={C.amber} />
            : j.is_live ? <Badge text="⚡ LIVE · HITNO" color={C.red} /> : <Badge text="Oglas" color={C.muted} />}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: C.green, fontWeight: '800', fontSize: 18 }}>{formatPay(j.pay_amount, j.pay_unit)}</Text>
          {j.tips ? <Text style={{ color: C.dim, fontSize: 11 }}>+ napojnice</Text> : null}
        </View>
      </View>

      {/* 2. naslov i poslodavac */}
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, marginTop: 8, lineHeight: 24 }}>{j.title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 3, gap: 8 }}>
        <Text style={{ color: j.is_vip ? C.amberLight : C.sky, fontWeight: '600', fontSize: 13 }}>{j.company_name}</Text>
        {j.company_verified
          ? <HelmVerified size={12} extra={j.company_rating ? ` · ★ ${Number(j.company_rating).toFixed(1)}` : ''} />
          : j.company_registry
          ? <Text style={{ color: C.green, fontSize: 12, fontWeight: '600' }}>🏛 Sudski registar</Text>
          : <Text style={{ color: C.dim, fontSize: 12 }}>neverificiran</Text>}
      </View>

      {/* 3. sažeti meta-podaci u dva-tri prohodna reda */}
      <View style={{ marginTop: 10, gap: 4 }}>
        {vesselText(j) ? <Meta icon={vesselTypeLabel(j.vessel_type)?.icon ?? '⛵'} text={vesselText(j)} /> : null}
        <Meta icon="📍" text={`${j.location_name}${j.distance_km != null ? `  ·  ${Math.round(j.distance_km)} km` : ''}`} />
        <Meta icon="📅" text={`${formatRange(j.start_at, j.end_at)}${j.duration ? `  ·  ${j.duration}` : ''}`} />
        <Meta icon="👥" text={`${spotsLeft} ${spotsLeft === 1 ? 'mjesto' : 'mjesta'}${j.licence ? `  ·  ${j.licence}` : ''}`} />
      </View>

      {/* uvjeti za posadu (smještaj, prehrana) */}
      <CondRow cabin={j.crew_cabin} food={j.food} allowance={j.food_allowance} />

      {/* 4. preklapanje termina: suptilno narančasto upozorenje umjesto crvene barijere */}
      {busy ? (
        <View style={{ marginTop: 10, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(251,146,60,0.08)', borderLeftWidth: 3, borderLeftColor: C.orange }}>
          <Text style={{ color: C.orange, fontSize: 12, fontWeight: '600' }}>⚠️ Preklapa se s: {j.conflict}</Text>
        </View>
      ) : null}

      {isFilled ? (
        <Text style={{ color: C.sky, fontSize: 12, marginTop: 10 }}>
          Posada je pronađena{j.closed_at ? ` prije ${agoText(props.now - parseTs(j.closed_at))}` : ''}. Prijave su zatvorene.
        </Text>
      ) : null}

      {/* 5. dno: diskretno odbrojavanje + glavna radnja */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
        {!isFilled ? (
          <Text style={{ color: urgent ? C.red : soon ? C.amberLight : C.muted, fontSize: 12, fontWeight: urgent || soon ? '700' : '500', fontVariant: ['tabular-nums'], flexShrink: 1, marginRight: 8 }}>
            ⏳ Istječe za {shortCountdown(left)}
          </Text>
        ) : <View />}
        {st === 'pending' ? <Text style={{ color: C.sky, fontWeight: '700' }}>⏳ Prijava poslana</Text>
          : st === 'accepted' ? <Text style={{ color: C.green, fontWeight: '800' }}>✔ Prihvaćeni ste!</Text>
          : st === 'rejected' ? <Text style={{ color: C.dim, fontWeight: '600' }}>Nije odabrano</Text>
          : st === 'quit' ? <Text style={{ color: C.dim, fontWeight: '600' }}>Odustali ste</Text>
          : isFilled ? <Text style={{ color: C.dim, fontWeight: '600' }}>Popunjeno</Text>
          : busy ? (
            <Btn
              title="Zauzeto 🔒" small variant="ghost"
              onPress={() => Alert.alert('Termin je zauzet', `Ovaj posao se vremenski preklapa s ${j.conflict}. Prijava nije moguća.`)}
            />
          )
          : <Btn title="Prijavi se →" small variant={j.is_vip ? 'gold' : 'primary'} loading={props.applying} onPress={props.onApply} />}
      </View>
      {props.onReport ? (
        <Text onPress={props.onReport} style={{ color: C.dim, fontSize: 11, marginTop: 8, alignSelf: 'flex-end' }}>⚑ Prijavi oglas</Text>
      ) : null}
    </Card>
  );
}

// "Lagoon 42 · Katamaran · 12,8 m · 10 gostiju" (naziv se ne ponavlja ako je jednak vrsti)
function vesselText(j: FeedJob): string {
  const line = vesselLine(j.vessel_type, j.vessel_length, j.vessel_guests);
  const name = j.vessel && j.vessel !== vesselTypeLabel(j.vessel_type)?.label ? j.vessel : '';
  return [name, line].filter(Boolean).join(' · ');
}

function Meta(props: { icon: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 12, width: 22 }}>{props.icon}</Text>
      <Text style={{ color: C.muted, fontSize: 13, flex: 1 }}>{props.text}</Text>
    </View>
  );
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
  return h === 1 ? '1 sat' : h < 5 ? `${h} sata` : `${h} sati`;
}
