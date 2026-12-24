import React from 'react';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// U Expo Go (razvojni način) push obavijesti na Androidu ne rade, pa ih tamo preskačemo.
// U pravoj instaliranoj aplikaciji (APK) rade normalno.
const IN_EXPO_GO = Constants.executionEnvironment === 'storeClient';

let currentToken: string | null = null;
let handlerSet = false;

// ---------------- DODIR NA OBAVIJEST ----------------
// Svaka obavijest iz baze nosi podatke, npr. { type: 'accepted', job_id }, { type: 'rating', application_id }.
// Dodir otvara odgovarajući ekran: WorkerApp / EmployerApp slušaju preko useNotificationTap().
export type PushData = { type?: string; job_id?: string; application_id?: string; certificate_id?: string };
const tapListeners = new Set<(d: PushData) => void>();
let pendingTap: PushData | null = null;      // dodir prije nego se ekran učitao (npr. hladno pokretanje)
const handledTaps = new Set<string>();       // ista obavijest se ne otvara dvaput

function dispatchTap(id: string, data: PushData | undefined) {
  if (!data || handledTaps.has(id)) return;
  handledTaps.add(id);
  if (tapListeners.size) tapListeners.forEach((f) => f(data));
  else pendingTap = data;
}

// dodir na obavijest u popisu pod zvoncem: isto kao dodir na push obavijest
export function openNotificationTarget(data: PushData) {
  if (tapListeners.size) tapListeners.forEach((f) => f(data));
}

// ekran se prijavi za dodire; ako je dodir stigao ranije, odmah ga dobije
export function useNotificationTap(handler: (d: PushData) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    const f = (d: PushData) => ref.current(d);
    tapListeners.add(f);
    if (pendingTap) { const d = pendingTap; pendingTap = null; setTimeout(() => f(d), 0); }
    return () => { tapListeners.delete(f); };
  }, []);
}

let tapSetup = false;
function setupTapHandling(Notifications: any) {
  if (tapSetup) return;
  tapSetup = true;
  Notifications.addNotificationResponseReceivedListener((r: any) => {
    dispatchTap(r?.notification?.request?.identifier ?? String(Date.now()), r?.notification?.request?.content?.data);
  });
  // aplikacija je bila zatvorena i otvorena dodirom na obavijest
  Notifications.getLastNotificationResponseAsync?.().then((r: any) => {
    if (!r) return;
    const sent = Number(r?.notification?.date ?? 0);
    // samo nedavni dodir (inače bi se stara obavijest otvarala pri svakom pokretanju)
    if (sent && Date.now() - (sent < 1e12 ? sent * 1000 : sent) > 10 * 60 * 1000) return;
    dispatchTap(r?.notification?.request?.identifier ?? 'last', r?.notification?.request?.content?.data);
  }).catch(() => {});
}

export async function registerForPush(): Promise<void> {
  if (IN_EXPO_GO || Platform.OS === 'web') return; // na webu (PC) obavijesti ne koristimo
  try {
    // učitavamo tek ovdje, da Expo Go ne prijavljuje upozorenja
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Notifications = require('expo-notifications');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Device = require('expo-device');
    if (!Device.isDevice) return;

    if (!handlerSet) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true,
          shouldPlaySound: true, shouldSetBadge: false,
        }),
      });
      handlerSet = true;
    }
    setupTapHandling(Notifications);

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Ponude i prijave',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.log('Push: nedostaje EAS projectId (pokrenite "eas init").');
      return;
    }
    const token: string = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    currentToken = token;
    await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  } catch (e) {
    console.log('Push obavijesti nisu uključene:', e);
  }
}

// Odjava: maknemo token da ovaj mobitel više ne prima obavijesti za taj račun
export async function logout(): Promise<void> {
  try {
    if (currentToken) await supabase.from('push_tokens').delete().eq('token', currentToken);
  } catch {
    // nije presudno
  }
  currentToken = null;
  await supabase.auth.signOut();
}
