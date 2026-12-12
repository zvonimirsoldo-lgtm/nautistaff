// JEDNOLIČAN FONT (Lora, serifni – po Leinom predlošku) u cijeloj aplikaciji.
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

// Lora ima debljine 400-700; 800 i 900 prikazuju se kao 700 (bold)
const FAMILY: Record<string, string> = {
  '400': 'Lora_400Regular',
  '500': 'Lora_500Medium',
  '600': 'Lora_600SemiBold',
  '700': 'Lora_700Bold',
  '800': 'Lora_700Bold',
  '900': 'Lora_700Bold',
};

let ready = false;

// Učitavanje fonta; poziva se jednom na startu (App.tsx). Nikad ne baca grešku.
export async function loadFonts(): Promise<void> {
  try {
    const Font = require('expo-font');
    const lora = require('@expo-google-fonts/lora');
    await Font.loadAsync({
      Lora_400Regular: lora.Lora_400Regular,
      Lora_500Medium: lora.Lora_500Medium,
      Lora_600SemiBold: lora.Lora_600SemiBold,
      Lora_700Bold: lora.Lora_700Bold,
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

// UVEĆANA SLOVA (postavke vida na mobitelu): tekst raste najviše do 1,3x.
// Kod uobičajene veličine slova ništa se ne mijenja; kod jako uvećanih slova
// tekst je i dalje veći, ali se oznake i gumbi više ne preklapaju.
export const MAX_FONT_SCALE = 1.3;

// ugniježđeni tekst nasljeđuje debljinu od roditelja
const WeightCtx = createContext<string>('400');

export const Text = forwardRef<RNText, TextProps>(function Text(props, ref) {
  const parent = useContext(WeightCtx);
  const maxScale = props.maxFontSizeMultiplier ?? MAX_FONT_SCALE;
  if (!ready) return <RNText ref={ref} {...props} maxFontSizeMultiplier={maxScale} />;
  const flat: any = StyleSheet.flatten(props.style) || {};
  const w = weightKey(flat.fontWeight) ?? parent;
  return (
    <WeightCtx.Provider value={w}>
      <RNText
        ref={ref}
        {...props}
        maxFontSizeMultiplier={maxScale}
        style={[props.style, flat.fontFamily ? null : { fontFamily: FAMILY[w] ?? FAMILY['400'], fontWeight: 'normal' }]}
      />
    </WeightCtx.Provider>
  );
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput(props, ref) {
  const maxScale = props.maxFontSizeMultiplier ?? MAX_FONT_SCALE;
  if (!ready) return <RNTextInput ref={ref} {...props} maxFontSizeMultiplier={maxScale} />;
  const flat: any = StyleSheet.flatten(props.style) || {};
  const w = weightKey(flat.fontWeight) ?? '400';
  return (
    <RNTextInput
      ref={ref}
      {...props}
      maxFontSizeMultiplier={maxScale}
      style={[props.style, flat.fontFamily ? null : { fontFamily: FAMILY[w] ?? FAMILY['400'], fontWeight: 'normal' }]}
    />
  );
});
