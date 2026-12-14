import React, { useState } from 'react';
import { Text } from '../../ui';
import { Alert } from '../../alert';
import { supabase } from '../../supabase';
import { Btn, Field, Screen, Title } from '../../components';
import { C } from '../../theme';
import { errorText, oibValid } from '../../utils';
import { logout } from '../../push';
import { tr } from '../../i18n';

export default function CompanySetupScreen(props: { userId: string; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [oib, setOib] = useState('');
  const [base, setBase] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    if (name.trim().length < 2) return Alert.alert(tr('Upišite naziv tvrtke.', 'Enter the company name.'));
    if (oib.trim() && !oibValid(oib.trim())) return Alert.alert(tr('OIB nije ispravan', 'Invalid OIB'), tr('Provjerite 11 znamenki – kontrolna znamenka ne odgovara.', 'Check the 11 digits – the check digit does not match.'));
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
    if (error) Alert.alert(tr('Greška', 'Error'), /companies_oib_unique/.test(errorText(error)) ? tr('Ovaj OIB je već povezan s drugim računom u aplikaciji.', 'This OIB is already linked to another account in the app.') : errorText(error));
    else props.onCreated();
  }

  return (
    <Screen>
      <Title>{tr('Podaci o tvrtki', 'Company details')}</Title>
      <Text style={{ color: C.muted, marginBottom: 16 }}>
        {tr('Prije prve objave upišite podatke o tvrtki. Posada ih vidi uz svaki vaš oglas.', 'Before your first job post, enter your company details. Crew see them with every job you post.')}
      </Text>
      <Field label={tr('Naziv tvrtke / agencije', 'Company / agency name')} value={name} onChangeText={setName} placeholder={tr('npr. Navis Charter Trogir', 'e.g. Navis Charter Trogir')} />
      <Field label={tr('OIB (neobavezno za test)', 'OIB – Croatian tax no. (optional for testing)')} value={oib} onChangeText={setOib} keyboardType="number-pad" maxLength={11} />
      <Field label={tr('Baza / marina', 'Base / marina')} value={base} onChangeText={setBase} placeholder={tr('npr. Marina Trogir', 'e.g. Marina Trogir')} />
      <Field label={tr('Glavni kontakt broj (vidi ga samo kandidat kojeg prihvatite)', 'Main contact number (only the candidate you accept sees it)')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={tr('npr. 098 765 4321', 'e.g. +385 98 765 4321')} />
      <Text style={{ color: C.dim, fontSize: 11, marginBottom: 8 }}>
        {tr('Plovila s uvjetima za posadu i dodatne kontakt brojeve (baze, ured) dodajete nakon toga, u karticama „Flota" i „Tvrtka".', 'You add boats with crew conditions and extra contact numbers (bases, office) afterwards, in the “Fleet” and “Company” tabs.')}
      </Text>
      <Btn title={tr('Spremi i nastavi', 'Save and continue')} onPress={create} loading={busy} style={{ marginTop: 8 }} />
      <Btn title={tr('Odjava', 'Log out')} variant="ghost" onPress={logout} style={{ marginTop: 24 }} />
    </Screen>
  );
}
