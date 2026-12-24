// OZNAKA TVRTKE GORE DESNO (poslodavac): ime tvrtke + OIB, kormilo ako je verificirana.
// Klik / dodir otvara podatke iz Sudskog registra:
//   računalo (web) -> padajući prozor ispod oznake
//   mobitel        -> donji prozor
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from './ui';
import { supabase } from './supabase';
import { C } from './theme';
import { tr } from './i18n';
import { Icon } from './icons';
import { HelmVerified } from './components';
import { RegistryCheck, RegistryInfo } from './registry';
import { useWideWeb } from './webui';

type Company = RegistryInfo & { id: string; name: string; verified: boolean };

// controlled: bez oznake, samo donji prozor s podacima (otvara se iz izbornika profila na mobitelu)
export default function CompanyBadge(props: { ownerId: string; controlled?: boolean; open?: boolean; onClose?: () => void }) {
  const wide = useWideWeb();
  const { width } = useWindowDimensions();
  // na mobitelu oznaka ne smije potisnuti naziv aplikacije (uži ekrani -> uža oznaka)
  const mobMax = Math.max(80, Math.min(125, width - 270));
  const [c, setC] = useState<Company | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ right: number; top: number } | null>(null);
  const ref = useRef<View>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('companies')
      .select('id, name, verified, oib, registry_ok, registry_name, registry_short_name, registry_mbs, registry_status, registry_address, registry_legal_form, registry_checked_at')
      .eq('owner_id', props.ownerId).maybeSingle();
    setC((data as Company) ?? null);
  }, [props.ownerId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (props.controlled && props.open) load(); }, [props.controlled, props.open, load]);

  if (props.controlled && !c) return null;
  // tvrtka još nije upisana (prvi koraci) -> samo natpis uloge
  if (!c) return <Text style={{ color: C.amberLight, fontSize: 11, fontWeight: '800' }}>{tr('POSLODAVAC', 'EMPLOYER')}</Text>;

  function show() {
    load();   // svježi podaci (npr. nakon "Uredi profil")
    if (wide) {
      ref.current?.measureInWindow((x, y, w, h) => {
        const winW = (globalThis as any).innerWidth ?? x + w;
        setPos({ right: Math.max(8, winW - (x + w)), top: y + h + 6 });
        setOpen(true);
      });
    } else setOpen(true);
  }

  const content = (
    <View>
      <RegistryCheck info={c} onChecked={load} editable={false} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.cardAlt }}>
        <Text style={{ color: C.muted, fontSize: 13 }}>NautiStaff</Text>
        {c.verified ? <HelmVerified label={tr('Verificiran poslodavac', 'Verified employer')} /> : (
          <Text style={{ color: c.registry_ok ? C.green : C.dim, fontSize: 12 }}>
            {c.registry_ok ? tr('čeka provjeru administratora', 'awaiting administrator review') : tr('nije verificiran', 'not verified')}
          </Text>
        )}
      </View>
    </View>
  );

  if (props.controlled) {
    const close = () => props.onClose?.();
    return (
      <Modal visible={!!props.open} transparent animationType="slide" onRequestClose={close}>
        <Pressable onPress={close} style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.55)' }} />
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: C.border, maxHeight: '85%' }}>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: '#334155', alignSelf: 'center', marginBottom: 12 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{c.name}</Text>
              <Pressable onPress={close} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
            </View>
            {content}
          </ScrollView>
        </View>
      </Modal>
    );
  }

  return (
    <>
      <Pressable ref={ref} onPress={show} accessibilityLabel={tr('Podaci o tvrtki', 'Company details')}
        style={{
          flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5,
          borderColor: open ? C.amberLight : 'rgba(251,191,36,0.45)', backgroundColor: 'rgba(251,191,36,0.06)', maxWidth: wide ? 300 : mobMax,
        }}>
        {c.verified ? <Image source={require('../assets/helm.png')} style={{ width: 16, height: 16, marginRight: 7 }} /> : null}
        <View style={{ flexShrink: 1 }}>
          <Text style={{ color: C.text, fontWeight: '700', fontSize: wide ? 14 : 12 }} numberOfLines={1}>{c.name}</Text>
          {c.oib && wide ? <Text style={{ color: C.muted, fontSize: 10 }} numberOfLines={1}>OIB {c.oib}</Text> : null}
        </View>
        {wide ? <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={C.muted} style={{ marginLeft: 6 }} /> : null}
      </Pressable>

      {wide ? (
        <Modal visible={open && !!pos} transparent animationType="none" onRequestClose={() => setOpen(false)}>
          <Pressable onPress={() => setOpen(false)} style={{ flex: 1 }}>
            {pos ? (
              <Pressable onPress={() => {}} style={{ position: 'absolute', right: pos.right, top: pos.top, width: 440, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 16, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20 }}>
                {content}
              </Pressable>
            ) : null}
          </Pressable>
        </Modal>
      ) : (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.55)' }} />
          <View style={{ backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: C.border, maxHeight: '85%' }}>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: '#334155', alignSelf: 'center', marginBottom: 12 }} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{c.name}</Text>
                <Pressable onPress={() => setOpen(false)} hitSlop={10}><Icon name="close" size={22} color={C.muted} /></Pressable>
              </View>
              {content}
            </ScrollView>
          </View>
        </Modal>
      )}
    </>
  );
}
