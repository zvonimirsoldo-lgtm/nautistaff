import React, { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { KeyboardPad } from './keyboard';
import { Text } from './ui';
import { Alert } from './alert';
import { supabase } from './supabase';
import { Btn, Chips, Field, useToast, BtnRow } from './components';
import { useAuth } from './auth';
import { C } from './theme';
import { errorText } from './utils';
import { IconText } from './icons';
import { tr } from './i18n';

const REASONS = [
  'Lažan ili obmanjujući oglas',
  'Neprijavljeni rad ili nezakoniti uvjeti',
  'Uvredljiv ili diskriminirajući sadržaj',
  'Prijevara ili zlouporaba',
  'Nešto drugo',
];
const RATING_REASONS = [
  'Netočna ili lažna ocjena',
  'Uvredljiv komentar',
  'Osobni podaci u komentaru',
  'Nismo surađivali',
  'Nešto drugo',
];

// razlog se u bazu sprema na hrvatskom (čita ga administrator); ovo je samo prikaz na engleskom
const REASON_EN: Record<string, string> = {
  'Lažan ili obmanjujući oglas': 'Fake or misleading job', 'Neprijavljeni rad ili nezakoniti uvjeti': 'Undeclared work or illegal conditions',
  'Uvredljiv ili diskriminirajući sadržaj': 'Offensive or discriminatory content', 'Prijevara ili zlouporaba': 'Fraud or abuse',
  'Nešto drugo': 'Something else', 'Netočna ili lažna ocjena': 'Inaccurate or fake rating', 'Uvredljiv komentar': 'Offensive comment',
  'Osobni podaci u komentaru': 'Personal data in the comment', 'Nismo surađivali': 'We did not work together',
};

export type ReportTarget = { jobId?: string; userId?: string; ratingId?: string; label: string } | null;

// Prijava sumnjivog oglasa ili korisnika administratoru
export default function ReportModal(props: { target: ReportTarget; onClose: () => void }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const reasons = props.target?.ratingId ? RATING_REASONS : REASONS;
  useEffect(() => { setReason(reasons[0]); }, [props.target?.ratingId]);

  async function send() {
    if (!props.target || !profile) return;
    setBusy(true);
    const { error } = await supabase.from('reports').insert({
      reporter_id: profile.id,
      job_id: props.target.jobId ?? null,
      reported_user_id: props.target.userId ?? null,
      ...(props.target.ratingId ? { rating_id: props.target.ratingId } : {}),
      reason,
      details: details.trim(),
    });
    setBusy(false);
    if (error) return Alert.alert(tr('Prijava nije poslana', 'Report not sent'), errorText(error));
    setDetails('');
    props.onClose();
    toast(tr('Hvala! Prijavu ćemo pregledati.', 'Thank you! We will review the report.'));
  }

  return (
    <Modal visible={!!props.target} transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardPad style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 }}>
        <View style={{ backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16 }}>
          <IconText icon="flag-outline" iconColor={C.red} color={C.text} size={16} bold>{tr('Prijavi', 'Report')}</IconText>
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>{props.target?.label}</Text>
          <Chips label={tr('Razlog', 'Reason')} options={reasons.map((r) => ({ value: r, label: tr(r, REASON_EN[r] ?? r) }))} value={reason} onChange={setReason} />
          <Field label={tr('Opis (neobavezno)', 'Description (optional)')} value={details} onChangeText={setDetails} multiline maxLength={1000}
                 style={{ minHeight: 70, textAlignVertical: 'top' }} placeholder={tr('Što se dogodilo?', 'What happened?')} />
          <BtnRow>
            <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={props.onClose} />
            <Btn title={tr('Pošalji prijavu', 'Send report')} small variant="danger" onPress={send} loading={busy} />
          </BtnRow>
        </View>
      </KeyboardPad>
    </Modal>
  );
}
