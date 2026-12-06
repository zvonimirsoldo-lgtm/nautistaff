// IKONE u jedinstvenom stilu (stil C):
//  - opće ikone: MaterialCommunityIcons (dolaze s Expoom, bez novog APK-a)
//  - vrste plovila: vlastite ikone (assets/boats/*.png, bijele) koje se oboje bojom teksta
import React from 'react';
import { Image, View, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text } from './ui';
import { C } from './theme';

export type MdiName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const BOATS = {
  sailboat: require('../assets/boats/sailboat.png'),
  catamaran: require('../assets/boats/catamaran.png'),
  motor_yacht: require('../assets/boats/motor_yacht.png'),
  gulet: require('../assets/boats/gulet.png'),
  mini_cruiser: require('../assets/boats/mini_cruiser.png'),
  rib: require('../assets/boats/rib.png'),
  speedboat: require('../assets/boats/speedboat.png'),
} as const;
export type BoatName = keyof typeof BOATS;

// "boat:catamaran" ili ime MDI ikone ("map-marker-outline")
export type IconName = MdiName | `boat:${BoatName | 'other'}`;

export function Icon(props: { name: IconName; size?: number; color?: string; style?: ViewStyle }) {
  const size = props.size ?? 18;
  const color = props.color ?? C.muted;
  if (typeof props.name === 'string' && props.name.startsWith('boat:')) {
    const key = props.name.slice(5) as BoatName | 'other';
    if (key === 'other' || !BOATS[key as BoatName]) {
      return <MaterialCommunityIcons name="anchor" size={size} color={color} style={props.style as any} />;
    }
    return <Image source={BOATS[key as BoatName]} style={[{ width: size, height: size, tintColor: color }, props.style as any]} resizeMode="contain" />;
  }
  return <MaterialCommunityIcons name={props.name as MdiName} size={size} color={color} style={props.style as any} />;
}

// ikona + tekst u jednom redu (npr. lokacija, datum, broj mjesta)
export function IconText(props: {
  icon: IconName; children: React.ReactNode; color?: string; iconColor?: string; size?: number; bold?: boolean;
  style?: ViewStyle; numberOfLines?: number;
}) {
  const size = props.size ?? 13;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, props.style]}>
      <Icon name={props.icon} size={size + 3} color={props.iconColor ?? C.sky} style={{ marginRight: 7 }} />
      <Text numberOfLines={props.numberOfLines} style={{ color: props.color ?? C.muted, fontSize: size, fontWeight: props.bold ? '700' : '400', flexShrink: 1 }}>
        {props.children}
      </Text>
    </View>
  );
}
