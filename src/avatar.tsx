// FOTOGRAFIJA PROFILA (posada) i LOGO TVRTKE (poslodavac) - v2.31
// Slike su u javnom spremniku "avatars" u mapi korisnika: <uid>/<vrijeme>.jpg
// Odabir ide preko postojećeg izbornika datoteka (bez novog builda): galerija/datoteke, najviše 3 MB.
import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, View, ViewStyle } from 'react-native';
import { Text } from './ui';
import { Icon } from './icons';
import { C } from './theme';
import { tr } from './i18n';
import { supabase } from './supabase';
import { pickFile } from './files';
import { Alert } from './alert';
import { errorText } from './utils';

const MAX_MB = 3;

// promjena vlastite fotografije -> osvježi krug gore desno
export const photoListeners = new Set<() => void>();
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// javni link na sliku (bez prijave, ali putanju zna samo aplikacija)
export function photoUrl(path?: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

export function initialsOf(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// Krug s fotografijom ili inicijalima; za tvrtku (logo) zaobljeni kvadrat s kormilom
export function Avatar(props: { path?: string | null; name?: string | null; size?: number; logo?: boolean; style?: ViewStyle }) {
  const size = props.size ?? 48;
  const radius = props.logo ? Math.round(size * 0.22) : size / 2;
  const url = photoUrl(props.path);
  const [failed, setFailed] = useState(false);
  const box: ViewStyle = { width: size, height: size, borderRadius: radius, overflow: 'hidden', flexShrink: 0 };
  if (url && !failed) {
    return (
      <View style={[box, { backgroundColor: C.avatarBg }, props.style]}>
        <Image source={{ uri: url }} style={{ width: size, height: size }} resizeMode="cover" onError={() => setFailed(true)} />
      </View>
    );
  }
  if (props.logo) {
    return (
      <View style={[box, { backgroundColor: C.logoBg, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }, props.style]}>
        <Icon name="ship-wheel" size={Math.round(size * 0.55)} color={C.amber} />
      </View>
    );
  }
  return (
    <View style={[box, { backgroundColor: C.avatarBg, alignItems: 'center', justifyContent: 'center' }, props.style]}>
      <Text style={{ color: C.muted, fontWeight: '800', fontSize: Math.round(size * 0.36) }}>{initialsOf(props.name)}</Text>
    </View>
  );
}

// Odabir slike i slanje; vraća novu putanju (staru sliku briše)
export async function pickAndUploadPhoto(userId: string, oldPath?: string | null): Promise<string | null> {
  const f = await pickFile(TYPES);
  if (!f) return null;
  if (f.size > MAX_MB * 1024 * 1024) throw new Error(tr(`Slika je veća od ${MAX_MB} MB. Odaberite manju ili je smanjite.`, `The image is larger than ${MAX_MB} MB. Choose a smaller one or resize it.`));
  const mime = (f.mimeType || '').toLowerCase();
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : ['jpg', 'jpeg'].includes(f.ext) || mime.includes('jpeg') ? 'jpg' : '';
  if (!ext) throw new Error(tr('Odaberite sliku (JPG ili PNG).', 'Choose an image (JPG or PNG).'));
  const path = `${userId}/${Date.now()}.${ext}`;
  const body = await fetch(f.uri).then((r) => r.arrayBuffer());
  const { error } = await supabase.storage.from('avatars').upload(path, body, {
    contentType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, upsert: false,
  });
  if (error) throw error;
  if (oldPath) await supabase.storage.from('avatars').remove([oldPath]).catch(() => {});
  return path;
}

export async function removePhoto(path?: string | null): Promise<void> {
  if (path) await supabase.storage.from('avatars').remove([path]).catch(() => {});
}

// Fotografija s gumbom kamere: dodaj / promijeni / ukloni.
// save(path) zapisuje novu putanju u bazu (profiles.avatar_path ili companies.logo_path)
export function PhotoEditor(props: {
  userId: string; path: string | null; name?: string | null; size?: number; logo?: boolean;
  save: (path: string | null) => Promise<void>;
  onPreview?: () => void;   // dodir na sliku: "kako me vide drugi"
}) {
  const size = props.size ?? 96;
  const [busy, setBusy] = useState(false);

  async function change() {
    setBusy(true);
    try {
      const p = await pickAndUploadPhoto(props.userId, props.path);
      if (p) { await props.save(p); photoListeners.forEach((f) => f()); }
    } catch (e) {
      Alert.alert(tr('Slika nije spremljena', 'Image not saved'), errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await props.save(null);
      await removePhoto(props.path);
      photoListeners.forEach((f) => f());
    } catch (e) {
      Alert.alert(tr('Greška', 'Error'), errorText(e));
    } finally {
      setBusy(false);
    }
  }
  // kružić s fotoaparatom: izmjena slike, uz pravila
  function edit() {
    if (busy) return;
    const title = props.logo ? tr('Logo tvrtke', 'Company logo') : tr('Fotografija profila', 'Profile photo');
    const msg = photoRules(props.logo).map((l) => `• ${l}`).join('\n');
    if (!props.path) {
      Alert.alert(title, msg, [
        { text: tr('Odustani', 'Cancel'), style: 'cancel' },
        { text: tr('Odaberi sliku', 'Choose image'), onPress: change },
      ]);
      return;
    }
    Alert.alert(title, msg, [
      { text: tr('Promijeni', 'Change'), onPress: change },
      { text: tr('Ukloni', 'Remove'), style: 'destructive', onPress: remove },
      { text: tr('Odustani', 'Cancel'), style: 'cancel' },
    ]);
  }

  return (
    <View style={{ width: size + 6, height: size + 6, alignSelf: 'center' }}>
      <Pressable onPress={props.onPreview ?? edit} hitSlop={4}
        accessibilityLabel={props.onPreview ? tr('Kako me vide drugi', 'How others see me') : tr('Promijeni sliku', 'Change image')}>
        <Avatar path={props.path} name={props.name} size={size} logo={props.logo} />
      </Pressable>
      <Pressable onPress={edit} hitSlop={10} accessibilityLabel={tr('Promijeni sliku', 'Change image')} style={{
        position: 'absolute', right: 0, bottom: 0, width: Math.max(30, size * 0.34), height: Math.max(30, size * 0.34),
        borderRadius: 999, backgroundColor: C.sky, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.card,
      }}>
        {busy ? <ActivityIndicator size="small" color={C.bg} /> : <Icon name="camera" size={15} color={C.bg} />}
      </Pressable>
    </View>
  );
}

// Pravila za sliku (prikazuju se u prozoru za izmjenu)
export function photoRules(logo?: boolean): string[] {
  return logo
    ? tr('Logo ili fotografija tvrtke|Bez neprimjerenog sadržaja|JPG ili PNG, najviše 3 MB|Vidi ga posada na vašim oglasima i u profilu tvrtke',
      'Company logo or photo|No inappropriate content|JPG or PNG, max 3 MB|Crew see it on your jobs and in the company profile').split('|')
    : tr('Samo vi, lice jasno vidljivo|Bez drugih osoba, logotipa i neprimjerenog sadržaja|JPG ili PNG, najviše 3 MB|Vide je poslodavci kojima se prijavite',
      'Only you, face clearly visible|No other people, logos or inappropriate content|JPG or PNG, max 3 MB|Employers you apply to can see it').split('|');
}
