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
import { pickFile, PickedFile } from './files';
import { PhotoFrameModal } from './photoFrame';
import { Alert } from './alert';
import { errorText } from './utils';

const MAX_MB = 3;

// promjena vlastite fotografije -> osvježi krug gore desno
export const photoListeners = new Set<() => void>();
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// OKVIR SLIKE (v2.47): povećanje i pomak spremaju se u ime datoteke, npr.
//   <uid>/1735400000000_c1.400_0.100_-0.050_1.3333.jpg   (z, x, y, omjer širina/visina)
// (Supabase Storage ne dopušta znak ~ u imenu, zato _c)
// Tako svi postojeći upiti (avatar_path / logo_path) automatski nose i okvir, bez promjene baze.
// z: 1 = slika točno prekriva okvir; <1 (samo logo) = cijela slika stane, ostatak je bijela pozadina.
// x, y: pomak središta slike u dijelovima veličine okvira.
export type Crop = { z: number; x: number; y: number; a: number };
const CROP_RE = /_c(-?[\d.]+)_(-?[\d.]+)_(-?[\d.]+)_([\d.]+)\.[a-z0-9]+$/i;
export function parseCrop(path?: string | null): Crop | null {
  const m = path ? path.match(CROP_RE) : null;
  if (!m) return null;
  const c = { z: Number(m[1]), x: Number(m[2]), y: Number(m[3]), a: Number(m[4]) };
  return [c.z, c.x, c.y, c.a].every((n) => Number.isFinite(n)) && c.z > 0 && c.a > 0 ? c : null;
}
export function cropSuffix(c: Crop): string {
  return `_c${c.z.toFixed(3)}_${c.x.toFixed(3)}_${c.y.toFixed(3)}_${c.a.toFixed(4)}`;
}
// položaj slike unutar okvira veličine S
export function cropLayout(c: Crop, S: number) {
  const W0 = c.a >= 1 ? S * c.a : S;
  const H0 = c.a >= 1 ? S : S / c.a;
  const W = W0 * c.z, H = H0 * c.z;
  return { width: W, height: H, left: (S - W) / 2 + c.x * S, top: (S - H) / 2 + c.y * S };
}
// pomak ograničen tako da slika ne izađe iz okvira (ili da ga uvijek prekriva)
export function clampCrop(c: Crop): Crop {
  const S = 1; const l = cropLayout({ ...c, x: 0, y: 0 }, S);
  const bx = Math.abs(l.width - S) / 2, by = Math.abs(l.height - S) / 2;
  return { ...c, x: Math.max(-bx, Math.min(bx, c.x)), y: Math.max(-by, Math.min(by, c.y)) };
}
export function minZoom(a: number, logo?: boolean): number {
  return logo ? 1 / Math.max(a, 1 / a) : 1;
}

// Slika u okviru (krug ili zaobljeni kvadrat) – s okvirom ako ga ima, inače "cover"
export function FramedImage(props: { path: string; size: number; logo?: boolean; onError?: () => void }) {
  const url = photoUrl(props.path)!;
  const c = parseCrop(props.path);
  if (!c) return <Image source={{ uri: url }} style={{ width: props.size, height: props.size }} resizeMode="cover" onError={props.onError} />;
  const l = cropLayout(c, props.size);
  return (
    <View style={{ width: props.size, height: props.size, backgroundColor: c.z < 1 ? '#ffffff' : undefined }}>
      <Image source={{ uri: url }} style={{ position: 'absolute', ...l }} resizeMode="stretch" onError={props.onError} />
    </View>
  );
}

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
        <FramedImage path={props.path!} size={size} logo={props.logo} onError={() => setFailed(true)} />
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
export async function pickPhoto(): Promise<PickedFile | null> {
  const f = await pickFile(TYPES);
  if (!f) return null;
  if (f.size > MAX_MB * 1024 * 1024) throw new Error(tr(`Slika je veća od ${MAX_MB} MB. Odaberite manju ili je smanjite.`, `The image is larger than ${MAX_MB} MB. Choose a smaller one or resize it.`));
  const mime = (f.mimeType || '').toLowerCase();
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : ['jpg', 'jpeg'].includes(f.ext) || mime.includes('jpeg') ? 'jpg' : '';
  if (!ext) throw new Error(tr('Odaberite sliku (JPG ili PNG).', 'Choose an image (JPG or PNG).'));
  return { ...f, ext };
}

// Slanje odabrane slike (s okvirom); vraća novu putanju (staru sliku briše)
export async function uploadPhoto(userId: string, f: PickedFile, crop: Crop | null, oldPath?: string | null): Promise<string> {
  const ext = f.ext;
  const path = `${userId}/${Date.now()}${crop ? cropSuffix(crop) : ''}.${ext}`;
  const body = await fetch(f.uri).then((r) => r.arrayBuffer());
  const { error } = await supabase.storage.from('avatars').upload(path, body, {
    contentType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, upsert: false,
  });
  if (error) throw error;
  if (oldPath) await supabase.storage.from('avatars').remove([oldPath]).catch(() => {});
  return path;
}

// Novi okvir za postojeću sliku: kopija pod novim imenom (s okvirom), stara se briše
export async function reframePhoto(userId: string, oldPath: string, crop: Crop): Promise<string> {
  const ext = (oldPath.split('.').pop() || 'jpg').toLowerCase();
  const path = `${userId}/${Date.now()}${cropSuffix(crop)}.${ext}`;
  const store = supabase.storage.from('avatars');
  let { error } = await store.copy(oldPath, path);
  if (error) {
    // rezerva: preuzmi i ponovno pošalji
    const body = await fetch(photoUrl(oldPath)!).then((r) => r.arrayBuffer());
    ({ error } = await store.upload(path, body, { contentType: ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`, upsert: false }));
  }
  if (error) throw error;
  await store.remove([oldPath]).catch(() => {});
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
  // prozor za namještanje okvira: nova slika (file) ili postojeća (samo okvir)
  const [frame, setFrame] = useState<{ uri: string; file: PickedFile | null; crop: Crop | null } | null>(null);

  async function change() {
    try {
      const f = await pickPhoto();
      if (f) setFrame({ uri: f.uri, file: f, crop: null });
    } catch (e) {
      Alert.alert(tr('Slika nije spremljena', 'Image not saved'), errorText(e));
    }
  }
  function adjust() {
    if (props.path) setFrame({ uri: photoUrl(props.path)!, file: null, crop: parseCrop(props.path) });
  }
  async function saveFrame(crop: Crop) {
    const fr = frame;
    setFrame(null);
    if (!fr) return;
    setBusy(true);
    try {
      const p = fr.file
        ? await uploadPhoto(props.userId, fr.file, crop, props.path)
        : await reframePhoto(props.userId, props.path!, crop);
      await props.save(p); photoListeners.forEach((f) => f());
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
      { text: tr('Namjesti okvir', 'Adjust framing'), onPress: adjust },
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
        {busy ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="camera" size={15} color="#ffffff" />}
      </Pressable>
      {frame ? (
        <PhotoFrameModal uri={frame.uri} initial={frame.crop} logo={props.logo}
          onCancel={() => setFrame(null)} onSave={saveFrame} />
      ) : null}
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
