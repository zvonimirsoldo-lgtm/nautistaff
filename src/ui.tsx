// JEDNOLIČAN FONT (Inter) u cijeloj aplikaciji.
// Neki mobiteli (npr. s promijenjenom temom) prikazuju aplikaciju serifnim fontom.
// Zato svi tekstovi koriste ove Text/TextInput umjesto onih iz react-native:
// font se uvijek uzima iz aplikacije, a debljina (fontWeight) bira odgovarajuću datoteku fonta.
// Ako se font iz bilo kojeg razloga ne učita, aplikacija radi sa sistemskim fontom.
import React, { createContext, forwardRef, useContext } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  TextInputProps,
  TextProps,
} from 'react-native';

const FAMILY: Record<string, string> = {
  '400': 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
  '900': 'Inter_900Black',
};

let ready = false;

// Učitavanje fonta; poziva se jednom na startu (App.tsx). Nikad ne baca grešku.
export async function loadFonts(): Promise<void> {
  try {
    const Font = require('expo-font');
    const inter = require('@expo-google-fonts/inter');
    await Font.loadAsync({
      Inter_400Regular: inter.Inter_400Regular,
      Inter_500Medium: inter.Inter_500Medium,
      Inter_600SemiBold: inter.Inter_600SemiBold,
      Inter_700Bold: inter.Inter_700Bold,
      Inter_800ExtraBold: inter.Inter_800ExtraBold,
      Inter_900Black: inter.Inter_900Black,
    });
    ready = true;
  } catch {
    ready = false; // ostaje sistemski font
  }
}

function weightKey(w: any): string | null {
  if (w == null) return null;
  if (w === 'normal') return '400';
  if (w === 'bold') return '700';
  const n = Number(w);
  if (!n) return null;
  if (n <= 400) return '400';
  if (n >= 900) return '900';
  return String(Math.round(n / 100) * 100);
}

// ugniježđeni tekst nasljeđuje debljinu od roditelja
const WeightCtx = createContext<string>('400');

export const Text = forwardRef<RNText, TextProps>(function Text(props, ref) {
  const parent = useContext(WeightCtx);
  if (!ready) return <RNText ref={ref} {...props} />;
  const flat: any = StyleSheet.flatten(props.style) || {};
  const w = weightKey(flat.fontWeight) ?? parent;
  return (
    <WeightCtx.Provider value={w}>
      <RNText
        ref={ref}
        {...props}
        style={[props.style, flat.fontFamily ? null : { fontFamily: FAMILY[w] ?? FAMILY['400'], fontWeight: 'normal' }]}
      />
    </WeightCtx.Provider>
  );
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput(props, ref) {
  if (!ready) return <RNTextInput ref={ref} {...props} />;
  const flat: any = StyleSheet.flatten(props.style) || {};
  const w = weightKey(flat.fontWeight) ?? '400';
  return (
    <RNTextInput
      ref={ref}
      {...props}
      style={[props.style, flat.fontFamily ? null : { fontFamily: FAMILY[w] ?? FAMILY['400'], fontWeight: 'normal' }]}
    />
  );
});
