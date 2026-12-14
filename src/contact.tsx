import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { Text } from './ui';
import { Alert } from './alert';
import { supabase } from './supabase';
import { Btn, useToast } from './components';
import { useWideWeb } from './webui';
import { C } from './theme';
import { tr } from './i18n';
import { errorText } from './utils';
import { IconText } from './icons';

type Contact = { name: string; company: string; phone: string; email: string };
type Phone = { label: string; phone: string; is_main: boolean; for_job: boolean };

// Hrvatski broj u međunarodni oblik za WhatsApp: 091 123 4567 -> 385911234567
function toWhatsApp(phone: string): string {
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '385' + d.slice(1);
  return d;
}

// 0953887979 -> 095 388 7979 (lakše čitanje i prepisivanje s ekrana računala)
function prettyPhone(phone: string): string {
  const d = phone.replace(/\s/g, '');
  if (/^0\d{9}$/.test(d)) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (/^0\d{8}$/.test(d)) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return phone;
}

// oznaka broja je spremljena na hrvatskom; česte oznake prikazujemo i na engleskom
export function contactLabel(l?: string | null): string {
  if (!l) return tr('Kontakt', 'Contact');
  const en: Record<string, string> = { 'Glavni kontakt': 'Main contact', 'Ured': 'Office', 'Baza': 'Base' };
  return tr(l, en[l] ?? l);
}

async function open(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(tr('Ne mogu otvoriti', 'Cannot open'), tr('Na mobitelu nije pronađena aplikacija za ovu radnju.', 'No app was found on this phone for this action.'));
  }
}

// Prikazuje kontakt druge strane nakon prihvaćanja prijave
export default function ContactBox(props: { applicationId: string; label: string }) {
  const [c, setC] = useState<Contact | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // brojevi tvrtke (samo kad posada gleda poslodavca): kontakt oglasa + glavni broj
  const [phones, setPhones] = useState<Phone[]>([]);
  // na računalu "Nazovi" nema smisla: veliki broj + Kopiraj broj, WhatsApp otvara WhatsApp Web
  const wide = useWideWeb();
  const toast = useToast();
  async function copy(phone: string) {
    try {
      await (globalThis as any).navigator.clipboard.writeText(phone.replace(/\s/g, ''));
      toast(tr('Broj kopiran', 'Number copied'));
    } catch {
      Alert.alert(tr('Broj', 'Number'), phone);
    }
  }
  const callButtons = (phone: string) => wide ? (
    <>
      <Btn title={tr('Kopiraj broj', 'Copy number')} icon="content-copy" small variant="ghost" onPress={() => copy(phone)} />
      <Btn title="WhatsApp Web" icon="whatsapp" small variant="green" onPress={() => open(`https://web.whatsapp.com/send?phone=${toWhatsApp(phone)}`)} />
    </>
  ) : (
    <>
      <Btn title={tr('Nazovi', 'Call')} icon="phone" small variant="green" onPress={() => open(`tel:${phone.replace(/\s/g, '')}`)} />
      <Btn title="WhatsApp" icon="whatsapp" small variant="green" onPress={() => open(`https://wa.me/${toWhatsApp(phone)}`)} />
    </>
  );
  const bigNumber = (phone: string) => (
    <IconText icon="phone" iconColor={C.green} color={C.text} size={20} bold style={{ marginTop: 4 }}>{prettyPhone(phone)}</IconText>
  );

  useEffect(() => {
    supabase.rpc('get_contact', { p_application_id: props.applicationId }).then(({ data, error }) => {
      if (error) setErr(errorText(error));
      else setC(((data ?? []) as Contact[])[0] ?? null);
    });
    supabase.rpc('get_contact_phones', { p_application_id: props.applicationId }).then(({ data, error }) => {
      if (!error) setPhones((data ?? []) as Phone[]); // za poslodavca koji gleda kandidata ovo namjerno ne vraća ništa
    });
  }, [props.applicationId]);

  if (err) return <Text style={{ color: C.red, fontSize: 12, marginTop: 6 }}>{err}</Text>;
  if (!c) return <Text style={{ color: C.dim, fontSize: 12, marginTop: 6 }}>{tr('Učitavanje kontakta…', 'Loading contact…')}</Text>;

  return (
    <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: 'rgba(52,211,153,0.08)', borderWidth: 1, borderColor: 'rgba(52,211,153,0.4)' }}>
      <Text style={{ color: C.green, fontSize: 11, fontWeight: '800', marginBottom: 2 }}>{props.label}</Text>
      <Text style={{ color: C.text, fontWeight: '800' }}>{c.name || c.company}</Text>
      {phones.length ? phones.map((p) => (
        <View key={p.phone + p.label} style={{ marginTop: 8 }}>
          {wide ? (
            <>
              <Text style={{ color: C.muted, fontSize: 12 }}>{contactLabel(p.label)}{p.for_job ? tr(' (za ovaj posao)', ' (for this job)') : p.is_main ? tr(' (glavni broj)', ' (main number)') : ''}</Text>
              {bigNumber(p.phone)}
            </>
          ) : (
            <IconText icon="phone-outline" size={12}>
              {contactLabel(p.label)}{p.for_job ? tr(' (za ovaj posao)', ' (for this job)') : p.is_main ? tr(' (glavni broj)', ' (main number)') : ''}: <Text style={{ color: C.text, fontWeight: '700' }}>{p.phone}</Text>
            </IconText>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{callButtons(p.phone)}</View>
        </View>
      )) : c.phone ? (wide ? bigNumber(c.phone) : <IconText icon="phone-outline" size={12}>{c.phone}</IconText>) : <Text style={{ color: C.dim, fontSize: 12 }}>{tr('Broj mobitela nije upisan', 'No mobile number entered')}</Text>}
      <IconText icon="email-outline" size={12} style={{ marginTop: phones.length ? 8 : 2 }}>{c.email}</IconText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {!phones.length && c.phone ? callButtons(c.phone) : null}
        <Btn title="E-mail" icon="email-outline" small variant="ghost" onPress={() => open(`mailto:${c.email}`)} />
      </View>
    </View>
  );
}
