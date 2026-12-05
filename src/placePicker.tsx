import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from './ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn } from './components';
import { C } from './theme';
import { PLACES, REGIONS } from './places';
import { Icon } from './icons';

export const GPS = 'gps';

// Gumb koji izgleda kao polje za unos; dodirom otvara popis mjesta
export function PlaceField(props: { label: string; value: string; onPress: () => void }) {
  const p = PLACES.find((x) => x.name === props.value);
  const text = props.value === GPS ? 'Moja trenutna lokacija' : p ? `${p.name}` : 'Odaberite mjesto';
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>{props.label}</Text>
      <Pressable
        onPress={props.onPress}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderColor: C.border, borderWidth: 1,
          borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon name={props.value === GPS ? 'crosshairs-gps' : 'map-marker-outline'} size={20} color={C.sky} style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{text}</Text>
          {p ? <Text style={{ color: C.dim, fontSize: 11 }}>{p.region}</Text> : null}
        </View>
        <Icon name="chevron-down" size={22} color={C.muted} />
      </Pressable>
    </View>
  );
}

// Popis mjesta po regijama, s tražilicom; odabir jednog mjesta
export function PlacePickerModal(props: {
  visible: boolean; value: string; onPick: (name: string) => void; onClose: () => void;
}) {
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return REGIONS
      .map((r) => ({ region: r, items: PLACES.filter((p) => p.region === r && (!needle || p.name.toLowerCase().includes(needle))) }))
      .filter((g) => g.items.length > 0);
  }, [q]);

  function pick(name: string) {
    props.onPick(name);
    setQ('');
    props.onClose();
  }

  const Row = (p: { name: string; sub?: string; selected: boolean }) => (
    <Pressable
      onPress={() => pick(p.name)}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12,
        borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: p.selected ? 'rgba(56,189,248,0.1)' : pressed ? C.cardAlt : 'transparent',
      })}
    >
      <View style={{
        width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: p.selected ? C.sky : C.muted,
        backgroundColor: p.selected ? C.skyDark : 'transparent', alignItems: 'center', justifyContent: 'center', marginRight: 12,
      }}>
        {p.selected ? <Icon name="check" size={14} color={C.bg} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: p.selected ? '900' : '600' }}>{p.name === GPS ? 'Moja trenutna lokacija (GPS)' : p.name}</Text>
        {p.sub ? <Text style={{ color: C.dim, fontSize: 11 }}>{p.sub}</Text> : null}
      </View>
    </Pressable>
  );

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <Text style={{ color: C.text, fontWeight: '900', fontSize: 17, flex: 1 }}>Mjesto polaska</Text>
          <Btn title="Zatvori" small variant="ghost" onPress={props.onClose} />
        </View>
        <View style={{ padding: 12 }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Traži mjesto, npr. Trogir"
            placeholderTextColor={C.dim}
            style={{ backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 12, color: C.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }}
          />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled">
          {!q.trim() ? <Row name={GPS} sub="Koristi lokaciju ovog mobitela" selected={props.value === GPS} /> : null}
          {groups.map((g) => (
            <View key={g.region}>
              <Text style={{ color: C.sky, fontWeight: '900', fontSize: 12, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {g.region}
              </Text>
              {g.items.map((p) => <Row key={p.name} name={p.name} selected={props.value === p.name} />)}
            </View>
          ))}
          {groups.length === 0 ? (
            <Text style={{ color: C.dim, textAlign: 'center', marginTop: 30 }}>
              Nema mjesta s tim imenom. Odaberite najbliže mjesto, a točnu marinu upišite u polje „Marina / vez".
            </Text>
          ) : null}
          <View style={{ height: 30 }} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
