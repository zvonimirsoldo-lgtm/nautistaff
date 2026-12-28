import * as Location from 'expo-location';
import { Linking } from 'react-native';

export type LatLng = { lat: number; lng: number };

// Zašto lokacija nije dobivena (v2.47.3):
//  denied       – aplikacija nema dopuštenje (i Android više ne pita -> treba Postavke)
//  services_off – lokacija je isključena na mobitelu
//  unavailable  – dopušteno i uključeno, ali mobitel trenutno ne zna gdje je (npr. u zatvorenom)
export type LocFail = 'denied' | 'services_off' | 'unavailable';
export type LocResult = { loc: LatLng; fail?: undefined } | { loc: null; fail: LocFail; canAsk?: boolean };

// trenutna lokacija s vremenskim ograničenjem (bez toga zna "visjeti" bez kraja)
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export async function getMyLocationDetailed(): Promise<LocResult> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted' && perm.canAskAgain !== false) perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { loc: null, fail: 'denied', canAsk: perm.canAskAgain !== false };
    const on = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!on) return { loc: null, fail: 'services_off' };
    const fresh = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000 }).catch(() => null);
    const pos = fresh
      ?? (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 15000).catch(() => null))
      ?? (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), 10000).catch(() => null))
      ?? (await Location.getLastKnownPositionAsync().catch(() => null));   // i starija zadnja poznata
    if (!pos) return { loc: null, fail: 'unavailable' };
    return { loc: { lat: pos.coords.latitude, lng: pos.coords.longitude } };
  } catch {
    return { loc: null, fail: 'unavailable' };
  }
}

// Traži dopuštenje i vraća približnu trenutnu lokaciju (ili null)
export async function getMyLocation(): Promise<LatLng | null> {
  return (await getMyLocationDetailed()).loc;
}

export function openAppSettings() {
  Linking.openSettings().catch(() => {});
}
