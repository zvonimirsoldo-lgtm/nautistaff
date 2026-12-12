// Tipkovnica ne smije prekriti polje u koje se piše.
// Od Androida 15 (i Expo SDK 54+) aplikacija se crta preko cijelog ekrana ("edge-to-edge"),
// pa se ekran više sam ne smanjuje kad se otvori tipkovnica. Zato to radimo ovdje:
// 1) ispod sadržaja dodamo prazan prostor točno onoliko koliko tipkovnica prekriva,
// 2) odskrolamo tako da polje u fokusu bude vidljivo iznad tipkovnice.
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, TextInput, View } from 'react-native';

const SHOW = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
const GAP = 24; // razmak između polja i tipkovnice

// koliko tipkovnica prekriva zadani okvir (0 kad je zatvorena)
function useKeyboardOverlap(wrapRef: { current: any }) {
  const [pad, setPad] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(SHOW, (e: any) => {
      const kbTop: number = e?.endCoordinates?.screenY ?? 0;
      const kbH: number = e?.endCoordinates?.height ?? 0;
      const node = wrapRef.current;
      if (!node?.measureInWindow || !kbTop) return setPad(kbH);
      node.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        setPad(Math.max(0, Math.round(y + h - kbTop)));
      });
    });
    const hide = Keyboard.addListener(HIDE, () => setPad(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return pad;
}

// Obični okvir (npr. dijalog u sredini ekrana) koji se podigne iznad tipkovnice
export function KeyboardPad(props: { style?: any; children: React.ReactNode }) {
  const ref = useRef<any>(null);
  const pad = useKeyboardOverlap(ref);
  return (
    <View ref={ref} style={[{ flex: 1 }, props.style, pad ? { paddingBottom: pad } : null]}>
      {props.children}
    </View>
  );
}

// ScrollView koji pazi na tipkovnicu – koristi se za sve obrasce
export function KeyboardScroll(props: any & { outerStyle?: any; scrollRef?: { current: any } }) {
  const { outerStyle, scrollRef, onScroll, children, ...rest } = props;
  const wrapRef = useRef<any>(null);
  const ownRef = useRef<any>(null);
  const svRef = scrollRef ?? ownRef;
  const scrollY = useRef(0);
  const pad = useKeyboardOverlap(wrapRef);

  // kad se tipkovnica otvori, provjeri je li polje u fokusu vidljivo i po potrebi odskrolaj
  useEffect(() => {
    if (!pad || Platform.OS === 'web') return;
    const t = setTimeout(() => {
      const input: any = (TextInput as any).State?.currentlyFocusedInput?.();
      const wrap = wrapRef.current;
      if (!input?.measureInWindow || !wrap?.measureInWindow) return;
      wrap.measureInWindow((_wx: number, wy: number, _ww: number, wh: number) => {
        input.measureInWindow((_ix: number, iy: number, _iw: number, ih: number) => {
          const visibleBottom = wy + wh - pad;
          const delta = iy + ih + GAP - visibleBottom;
          if (delta > 0) svRef.current?.scrollTo?.({ y: scrollY.current + delta, animated: true });
        });
      });
    }, 80);
    return () => clearTimeout(t);
  }, [pad]);

  return (
    <View ref={wrapRef} style={[{ flex: 1 }, outerStyle, pad ? { paddingBottom: pad } : null]}>
      <ScrollView
        ref={svRef}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e: any) => { scrollY.current = e?.nativeEvent?.contentOffset?.y ?? 0; onScroll?.(e); }}
        {...rest}
      >
        {children}
      </ScrollView>
    </View>
  );
}
