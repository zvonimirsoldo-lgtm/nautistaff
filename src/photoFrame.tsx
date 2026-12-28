// NAMJEŠTANJE OKVIRA SLIKE (v2.47): povećanje i pomak fotografije / loga unutar kružića ili kvadratića.
// Radi bez novog builda (bez dodatnih paketa): slika se ne reže, nego se spremi samo okvir (vidi avatar.tsx).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from './ui';
import { Btn, BtnRow } from './components';
import { C } from './theme';
import { tr } from './i18n';
import { Icon } from './icons';
import { clampCrop, Crop, cropLayout, minZoom } from './avatar';

const MAX_Z = 4;

export function PhotoFrameModal(props: {
  uri: string; initial: Crop | null; logo?: boolean;
  onCancel: () => void; onSave: (c: Crop) => void;
}) {
  const { width } = useWindowDimensions();
  const S = Math.min(260, width - 80);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [failed, setFailed] = useState(false);
  const cropRef = useRef<Crop | null>(null);
  cropRef.current = crop;

  // veličina slike (omjer širina/visina) – potrebna za izračun okvira
  useEffect(() => {
    Image.getSize(props.uri, (w, h) => {
      const a = w > 0 && h > 0 ? w / h : 1;
      const minZ = minZoom(a, props.logo);
      const init = props.initial ? { ...props.initial, a } : { z: props.logo ? minZ : 1, x: 0, y: 0, a };
      setCrop(clampCrop({ ...init, z: Math.max(minZ, Math.min(MAX_Z, init.z)) }));
    }, () => setFailed(true));
  }, [props.uri]);

  const minZ = crop ? minZoom(crop.a, props.logo) : 1;
  const setZoom = (z: number) => setCrop((c) => (c ? clampCrop({ ...c, z: Math.max(minZoom(c.a, props.logo), Math.min(MAX_Z, z)) }) : c));

  // povlačenje slike (prst ili miš)
  const start = useRef({ x: 0, y: 0 });
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { const c = cropRef.current; if (c) start.current = { x: c.x, y: c.y }; },
    onPanResponderMove: (_e, g) => {
      setCrop((c) => (c ? clampCrop({ ...c, x: start.current.x + g.dx / S, y: start.current.y + g.dy / S }) : c));
    },
    onPanResponderTerminationRequest: () => false,
  }), [S]);

  // klizač za povećanje
  const T = Math.min(220, S);
  const zStart = useRef(1);
  const slider = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const c = cropRef.current; if (!c) return;
      const mz = minZoom(c.a, props.logo);
      const f = Math.max(0, Math.min(1, e.nativeEvent.locationX / T));
      const z = mz + f * (MAX_Z - mz);
      zStart.current = z;
      setZoom(z);
    },
    onPanResponderMove: (_e, g) => {
      const c = cropRef.current; if (!c) return;
      const mz = minZoom(c.a, props.logo);
      setZoom(zStart.current + (g.dx / T) * (MAX_Z - mz));
    },
    onPanResponderTerminationRequest: () => false,
  }), [T, props.logo]);

  const radius = props.logo ? Math.round(S * 0.22) : S / 2;
  const frac = crop ? (crop.z - minZ) / (MAX_Z - minZ || 1) : 0;
  const bg = crop && crop.z < 1 ? '#ffffff' : C.avatarBg;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onCancel}>
      <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.6)', justifyContent: 'center', padding: 16 }}>
        <View style={{ backgroundColor: C.bg, borderRadius: 18, borderWidth: 1, borderColor: C.border, maxWidth: 420, width: '100%', alignSelf: 'center', padding: 16 }}>
          <Text style={{ color: C.text, fontWeight: '800', fontSize: 17 }}>
            {props.logo ? tr('Namjestite logo', 'Adjust the logo') : tr('Namjestite fotografiju', 'Adjust the photo')}
          </Text>
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 14 }}>
            {props.logo
              ? tr('Povucite sliku za pomak, klizačem je povećajte ili smanjite. Do kraja smanjen logo stane cijeli u okvir.', 'Drag the image to move it, use the slider to zoom. Fully zoomed out, the whole logo fits in the frame.')
              : tr('Povucite sliku za pomak, klizačem je povećajte.', 'Drag the image to move it, use the slider to zoom.')}
          </Text>

          <View style={{ alignItems: 'center' }}>
            <View {...drag.panHandlers} style={{ width: S, height: S, borderRadius: radius, overflow: 'hidden', backgroundColor: bg, borderWidth: 2, borderColor: C.sky }}>
              {crop ? (
                <Image source={{ uri: props.uri }} style={{ position: 'absolute', ...cropLayout(crop, S) }} resizeMode="stretch" />
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  {failed ? <Text style={{ color: C.muted }}>{tr('Slika se ne može učitati.', 'The image cannot be loaded.')}</Text> : <ActivityIndicator color={C.sky} />}
                </View>
              )}
            </View>
          </View>

          {/* klizač: − [-----o----] + */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 16, gap: 10 }}>
            <Pressable onPress={() => crop && setZoom(crop.z - 0.2)} hitSlop={8} accessibilityLabel={tr('Smanji', 'Zoom out')}>
              <Icon name="magnify-minus-outline" size={22} color={C.muted} />
            </Pressable>
            <View {...slider.panHandlers} style={{ width: T, height: 28, justifyContent: 'center' }}>
              <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: C.line }} />
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, width: frac * T, height: 4, borderRadius: 2, backgroundColor: C.sky }} />
              <View pointerEvents="none" style={{ position: 'absolute', left: frac * T - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: C.sky, borderWidth: 3, borderColor: C.card }} />
            </View>
            <Pressable onPress={() => crop && setZoom(crop.z + 0.2)} hitSlop={8} accessibilityLabel={tr('Povećaj', 'Zoom in')}>
              <Icon name="magnify-plus-outline" size={22} color={C.muted} />
            </Pressable>
          </View>

          {/* kako izgleda u malom (popis kandidata, oglas) */}
          {crop ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14 }}>
              <View style={{ width: 44, height: 44, borderRadius: props.logo ? 10 : 22, overflow: 'hidden', backgroundColor: bg }}>
                <Image source={{ uri: props.uri }} style={{ position: 'absolute', ...cropLayout(crop, 44) }} resizeMode="stretch" />
              </View>
              <Text style={{ color: C.dim, fontSize: 12 }}>{tr('Ovako izgleda u malom', 'This is how it looks small')}</Text>
              <Pressable onPress={() => setCrop((c) => (c ? { ...c, z: props.logo ? minZoom(c.a, true) : 1, x: 0, y: 0 } : c))} hitSlop={8}>
                <Text style={{ color: C.sky, fontSize: 12, fontWeight: '800' }}>{tr('Vrati', 'Reset')}</Text>
              </Pressable>
            </View>
          ) : null}

          <BtnRow style={{ marginTop: 16 }}>
            <Btn title={tr('Odustani', 'Cancel')} small variant="ghost" onPress={props.onCancel} />
            <Btn title={tr('Spremi', 'Save')} icon="check" small variant="green" onPress={() => crop && props.onSave(crop)} disabled={!crop} />
          </BtnRow>
        </View>
      </View>
    </Modal>
  );
}
