import React, { useState } from 'react';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Field, Screen, Title } from '../../components';
import { C } from '../../theme';
import { errorText, oibValid } from '../../utils';
import { logout } from '../../push';

export default function CompanySetupScreen(props: { userId: string; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [oib, setOib] = useState('');
  const [base, setBase] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    if (name.trim().length < 2) return Alert.alert('Upišite naziv tvrtke.');
    if (oib.trim() && !oibValid(oib.trim())) return Alert.alert('OIB nije ispravan', 'Provjerite 11 znamenki – kontrolna znamenka ne odgovara.');
    setBusy(true);
    const { data: created, error } = await supabase.from('companies').insert({
      owner_id: props.userId,
      name: name.trim(),
      oib: oib.trim() || null,
      base: base.trim(),
    }).select('id').single();
    if (!error && phone.trim().length >= 5 && created) {
      // glavni kontakt tvrtke (kasnije se mogu dodati brojevi baza, ureda…)
      await supabase.from('company_contacts').insert({ company_id: created.id, label: 'Glavni kontakt', phone: phone.trim(), is_main: true });
    }
    setBusy(false);
    if (error) Alert.alert('Greška', /companies_oib_unique/.test(errorText(error)) ? 'Ovaj OIB je već povezan s drugim računom u aplikaciji.' : errorText(error));
    else props.onCreated();
  }

  return (
    <Screen>
      <Title>Podaci o tvrtki</Title>
      <Text style={{ color: C.muted, marginBottom: 16 }}>
        Prije prve objave upišite podatke o tvrtki. Posada ih vidi uz svaki vaš oglas.
      </Text>
      <Field label="Naziv tvrtke / agencije" value={name} onChangeText={setName} placeholder="npr. Navis Charter Trogir" />
      <Field label="OIB (neobavezno za test)" value={oib} onChangeText={setOib} keyboardType="number-pad" maxLength={11} />
      <Field label="Baza / marina" value={base} onChangeText={setBase} placeholder="npr. Marina Trogir" />
      <Field label="Glavni kontakt broj (vidi ga samo kandidat kojeg prihvatite)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="npr. 098 765 4321" />
      <Text style={{ color: C.dim, fontSize: 11, marginBottom: 8 }}>
        Plovila s uvjetima za posadu i dodatne kontakt brojeve (baze, ured) dodajete nakon toga, u karticama „Flota" i „Tvrtka".
      </Text>
      <Btn title="Spremi i nastavi" onPress={create} loading={busy} style={{ marginTop: 8 }} />
      <Btn title="Odjava" variant="ghost" onPress={logout} style={{ marginTop: 24 }} />
    </Screen>
  );
}
