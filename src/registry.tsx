import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from './ui';
import { Alert } from './alert';
import { supabase } from './supabase';
import { Btn, Field, useToast } from './components';
import { C } from './theme';
import { errorText, oibValid } from './utils';
import { IconText } from './icons';
import { getLang, tr } from './i18n';

export type RegistryInfo = {
  id?: string;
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

const STATUS_TEXT = (): Record<number, string> => ({ 1: tr('aktivan', 'active'), 0: tr('neaktivan', 'inactive'), 5: tr('brisan', 'deleted') });

// Prikaz podataka iz Sudskog registra (za poslodavca i administratora)
export function RegistryBox(props: { info: RegistryInfo }) {
  const r = props.info;
  if (!r.registry_checked_at) {
    return <IconText icon="bank-outline" iconColor={C.dim} color={C.dim} size={12}>{tr('Nije provjereno u Sudskom registru.', 'Not checked in the Court Register.')}</IconText>;
  }
  if (!r.registry_name) {
    return (
      <View style={{ padding: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)', backgroundColor: 'rgba(251,191,36,0.08)' }}>
        <IconText icon="bank-outline" iconColor={C.amberLight} color={C.amberLight} size={12} bold>{tr(`OIB ${r.oib} nije pronađen u Sudskom registru`, `OIB ${r.oib} not found in the Court Register`)}</IconText>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
          {tr('Obrti nisu u Sudskom registru (vode se u Obrtnom registru) – administrator ih provjerava ručno.', 'Sole traders are not in the Court Register (they are in the Crafts Register) – the administrator checks them manually.')}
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
        {ok ? tr('Sudski registar: tvrtka je aktivna', 'Court Register: the company is active') : `${tr('Sudski registar: status', 'Court Register: status')} ${STATUS_TEXT()[r.registry_status ?? -1] ?? r.registry_status}`}
      </IconText>
      <Text style={{ color: C.text, fontWeight: '800', marginTop: 4 }}>{r.registry_short_name || r.registry_name}</Text>
      {r.registry_short_name && r.registry_name && r.registry_name !== r.registry_short_name
        ? <Text style={{ color: C.muted, fontSize: 11 }}>{r.registry_name}</Text> : null}
      {r.registry_legal_form ? <Text style={{ color: C.muted, fontSize: 12 }}>{r.registry_legal_form}</Text> : null}
      {r.registry_address ? <IconText icon="map-marker-outline" size={12} style={{ marginTop: 2 }}>{r.registry_address}</IconText> : null}
      <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>
        OIB {r.oib}{r.registry_mbs ? ` · MBS ${r.registry_mbs}` : ''} · {tr('provjereno', 'checked')} {new Date(r.registry_checked_at).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'hr-HR')}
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
    if (!oibValid(v)) return Alert.alert(tr('OIB nije ispravan', 'Invalid OIB'), tr('Provjerite 11 znamenki – kontrolna znamenka ne odgovara.', 'Check the 11 digits – the check digit does not match.'));
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('provjera-oib', { body: { oib: v } });
    setBusy(false);
    if (error) return Alert.alert(tr('Provjera nije uspjela', 'Check failed'), errorText(error));
    const res = data as { ok: boolean; message?: string; found?: boolean; active?: boolean };
    if (!res?.ok) return Alert.alert(tr('Provjera nije uspjela', 'Check failed'), res?.message ?? tr('Nepoznata greška.', 'Unknown error.'));
    if (!res.found) toast(tr('OIB nije pronađen u Sudskom registru', 'OIB not found in the Court Register'));
    else if (res.active) toast(tr('Tvrtka je pronađena i aktivna u Sudskom registru', 'The company was found and is active in the Court Register'));
    else toast(tr('Tvrtka je pronađena, ali nije aktivna', 'The company was found but is not active'));
    props.onChecked();
  }

  // UKLANJANJE OIB-a (v2.46): npr. upisan tuđi OIB ili tvrtka (još) ne postoji.
  // Baza (protect_company_fields) pri promjeni OIB-a sama briše podatke iz Sudskog registra i verifikaciju.
  function removeOib() {
    if (!props.info.id) return;
    Alert.alert(
      tr('Ukloniti OIB?', 'Remove the OIB?'),
      tr('Uklonit će se OIB, podaci iz Sudskog registra i oznaka „Sudski registar". Ako je tvrtka bila verificirana (zlatno kormilo), verifikacija se također uklanja.',
         'The OIB, the Court Register data and the “Court Register” badge will be removed. If the company was verified (golden helm), the verification is removed too.'),
      [
        { text: tr('Odustani', 'Cancel'), style: 'cancel' },
        { text: tr('Ukloni', 'Remove'), style: 'destructive', onPress: async () => {
          setBusy(true);
          const { error } = await supabase.from('companies').update({ oib: null }).eq('id', props.info.id!);
          setBusy(false);
          if (error) return Alert.alert(tr('Greška', 'Error'), errorText(error));
          setOib('');
          toast(tr('OIB je uklonjen', 'The OIB was removed'));
          props.onChecked();
        } },
      ],
    );
  }

  return (
    <View>
      <RegistryBox info={props.info} />
      <View style={{ marginTop: 10 }}>
        {editable ? (
          <Field label={tr('OIB tvrtke', 'Company OIB')} value={oib} onChangeText={setOib} keyboardType="number-pad" maxLength={11} placeholder={tr('11 znamenki', '11 digits')} />
        ) : (
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 8 }}>
            {tr('OIB tvrtke:', 'Company OIB:')} <Text style={{ color: C.text, fontWeight: '800' }}>{props.info.oib || '—'}</Text>
          </Text>
        )}
        {editable || props.info.oib ? (
          <Btn icon="magnify" title={editable ? tr('Provjeri u Sudskom registru', 'Check in the Court Register') : tr('Provjeri ponovno', 'Check again')} small={!editable} variant={editable ? 'primary' : 'ghost'} onPress={check} loading={busy} />
        ) : null}
        {editable && props.info.oib && props.info.id ? (
          <Btn icon="trash-can-outline" title={tr('Ukloni OIB', 'Remove OIB')} small variant="ghost" onPress={removeOib} disabled={busy} style={{ marginTop: 8 }} />
        ) : null}
        <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>
          {tr('Oznaku „Sudski registar" aplikacija dodjeljuje automatski. Zlatno kormilo „Verificiran" daje administrator nakon pregleda.', 'The app assigns the “Court Register” badge automatically. The golden helm “Verified” is given by the administrator after review.')}
        </Text>
      </View>
    </View>
  );
}
