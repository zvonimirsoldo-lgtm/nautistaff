// Skočni prozori koji rade i na mobitelu i u pregledniku (web).
// Na mobitelu se koristi obični sistemski prozor (Alert iz React Nativea).
// Na webu sistemski Alert ne radi, pa ovdje crtamo vlastiti prozor s istim gumbima.
import React, { useEffect, useState } from 'react';
import { Alert as RNAlert, AlertButton, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from './ui';
import { C } from './theme';
import { tr } from './i18n';

type Dialog = { title: string; message?: string; buttons: AlertButton[] };

let queue: Dialog[] = [];
let notify: (() => void) | null = null;

function webAlert(title: string, message?: string, buttons?: AlertButton[]) {
  queue = [...queue, { title, message, buttons: buttons && buttons.length ? buttons : [{ text: tr('U redu', 'OK') }] }];
  notify?.();
}

// Isti oblik kao React Native Alert, pa se u ostatku koda ništa ne mijenja
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: any) {
    if (Platform.OS === 'web') webAlert(title, message, buttons);
    else RNAlert.alert(title, message, buttons, options);
  },
};

// Postavlja se jednom u App.tsx; na mobitelu ne crta ništa
export function WebDialogHost() {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    notify = () => setTick((t) => t + 1);
    return () => { notify = null; };
  }, []);
  if (Platform.OS !== 'web' || !queue.length) return null;

  const d = queue[0];
  const press = (b: AlertButton) => {
    queue = queue.slice(1);
    setTick((t) => t + 1);
    b.onPress?.(); // može otvoriti i novi prozor (npr. "Jeste li sigurni?")
  };
  const cancel = d.buttons.find((b) => b.style === 'cancel');

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => press(cancel ?? d.buttons[0])}>
      <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.75)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View style={{ width: '100%', maxWidth: 440, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 18 }}>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: '800', marginBottom: d.message ? 8 : 14 }}>{d.title}</Text>
          {d.message ? (
            <ScrollView style={{ maxHeight: 360, marginBottom: 14 }}>
              <Text style={{ color: C.muted, lineHeight: 20 }}>{d.message}</Text>
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {d.buttons.map((b, i) => (
              <Pressable
                key={i}
                onPress={() => press(b)}
                style={{
                  paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, marginLeft: 8, marginTop: 6,
                  borderWidth: 1,
                  borderColor: b.style === 'destructive' ? C.red : b.style === 'cancel' ? C.border : C.sky,
                  backgroundColor: b.style === 'cancel' ? 'transparent' : b.style === 'destructive' ? 'rgba(239,68,68,0.15)' : 'rgba(56,189,248,0.15)',
                }}
              >
                <Text style={{ color: b.style === 'destructive' ? C.red : b.style === 'cancel' ? C.muted : C.sky, fontWeight: '800' }}>{b.text}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
