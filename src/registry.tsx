import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from './ui';
import { Alert } from './alert';
import { supabase } from './supabase';
import { Btn, Field, useToast } from './components';
import { C } from './theme';
import { errorText, oibValid } from './utils';
import { IconText } from './icons';

export type RegistryInfo = {
  oib: string | null;
  registry_ok: boolean;
  registry_name: string | null;
  registry_short_name: string | null;
  registry_mbs: string | null;
  registry_status: number | null;
  registry_address: string | null;
  registry_legal_form: string | null;
  registry_checked_at: string | null;
};

const STATUS_TEXT: Record<number, string> = { 1: 'aktivan', 0: 'neaktivan', 5: 'brisan' };

// Prikaz podataka iz Sudskog registra (za poslodavca i administratora)
export function RegistryBox(props: { info: RegistryInfo }) {
  const r = props.info;
  if (!r.registry_checked_at) {
    return <IconText icon="bank-outline" iconColor={C.dim} color={C.dim} size={12}>Nije provjereno u Sudskom registru.</IconText>;
  }
  if (!r.registry_name) {
    return (
      <View style={{ padding: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)', backgroundColor: 'rgba(251,191,36,0.08)' }}>
        <IconText icon="bank-outline" iconColor={C.amberLight} color={C.amberLight} size={12} bold>OIB {r.oib} nije pronađen u Sudskom registru</IconText>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
          Obrti nisu u Sudskom registru (vode se u Obrtnom registru) – administrator ih provjerava ručno.
        </Text>
      </View>
    );
  }
  const ok = r.registry_ok;
  return (
    <View style={{
      padding: 10, borderRadius: 12, borderWidth: 1,
      borderColor: ok ? 'rgba(52,211,153,0.5)' : 'rgba(248,113,113,0.5)',
      backgroundColor: ok ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)',
    }}>
      <IconText icon="bank-outline" iconColor={ok ? C.green : C.red} color={ok ? C.green : C.red} size={12} bold>
        {ok ? 'Sudski registar: tvrtka je aktivna' : `Sudski registar: status ${STATUS_TEXT[r.registry_status ?? -1] ?? r.registry_status}`}
      </IconText>
      <Text style={{ color: C.text, fontWeight: '800', marginTop: 4 }}>{r.registry_short_name || r.registry_name}</Text>
      {r.registry_short_name && r.registry_name && r.registry_name !== r.registry_short_name
        ? <Text style={{ color: C.muted, fontSize: 11 }}>{r.registry_name}</Text> : null}
      {r.registry_legal_form ? <Text style={{ color: C.muted, fontSize: 12 }}>{r.registry_legal_form}</Text> : null}
      {r.registry_address ? <IconText icon="map-marker-outline" size={12} style={{ marginTop: 2 }}>{r.registry_address}</IconText> : null}
      <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>
        OIB {r.oib}{r.registry_mbs ? ` · MBS ${r.registry_mbs}` : ''} · provjereno {new Date(r.registry_checked_at).toLocaleDateString('hr-HR')}
      </Text>
    </View>
  );
}

// Poslodavac upiše OIB i pokrene provjeru (serverska funkcija "provjera-oib")
// editable=false: OIB se samo prikazuje (mijenja se tek nakon "Uredi profil")
export function RegistryCheck(props: { info: RegistryInfo; onChecked: () => void; editable?: boolean }) {
  const editable = props.editable ?? true;
  const toast = useToast();
  const [oib, setOib] = useState(props.info.oib ?? '');
  useEffect(() => { setOib(props.info.oib ?? ''); }, [props.info.oib]);
  const [busy, setBusy] = useState(false);

  async function check() {
    const v = oib.replace(/\s/g, '');
    if (!oibValid(v)) return Alert.alert('OIB nije ispravan', 'Provjerite 11 znamenki – kontrolna znamenka ne odgovara.');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('provjera-oib', { body: { oib: v } });
    setBusy(false);
    if (error) return Alert.alert('Provjera nije uspjela', errorText(error));
    const res = data as { ok: boolean; message?: string; found?: boolean; active?: boolean };
    if (!res?.ok) return Alert.alert('Provjera nije uspjela', res?.message ?? 'Nepoznata greška.');
    if (!res.found) toast('OIB nije pronađen u Sudskom registru');
    else if (res.active) toast('Tvrtka je pronađena i aktivna u Sudskom registru');
    else toast('Tvrtka je pronađena, ali nije aktivna');
    props.onChecked();
  }

  return (
    <View>
      <RegistryBox info={props.info} />
      <View style={{ marginTop: 10 }}>
        {editable ? (
          <Field label="OIB tvrtke" value={oib} onChangeText={setOib} keyboardType="number-pad" maxLength={11} placeholder="11 znamenki" />
        ) : (
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 8 }}>
            OIB tvrtke: <Text style={{ color: C.text, fontWeight: '800' }}>{props.info.oib || '—'}</Text>
          </Text>
        )}
        {editable || props.info.oib ? (
          <Btn icon="magnify" title={editable ? 'Provjeri u Sudskom registru' : 'Provjeri ponovno'} small={!editable} variant={editable ? 'primary' : 'ghost'} onPress={check} loading={busy} />
        ) : null}
        <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
          Oznaku „Sudski registar" aplikacija dodjeljuje automatski. Zlatno kormilo „Verificiran" daje administrator nakon pregleda.
        </Text>
      </View>
    </View>
  );
}
