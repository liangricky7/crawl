import { useCallback, useEffect, useState } from 'react';
import type { Mode } from '../../src/api';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { ModePicker, modeWords } from '../../src/FilterBar';
import { defaultModes, myName, supabase, useSession } from '../../src/auth';
import { initials } from '../../src/outings';
import { B, colors, ui } from '../../src/theme';

export default function AccountScreen() {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  // local copy so quick taps build on each other instead of on the last saved value
  const [modes, setModes] = useState(defaultModes(session));
  useEffect(() => setModes(defaultModes(session)), [session?.user.id]);
  // checked on focus: it changes in Settings, outside the app
  const [located, setLocated] = useState<boolean>();
  useFocusEffect(useCallback(() => { Location.getForegroundPermissionsAsync().then(p => setLocated(p.granted), () => {}); }, []));

  const save = async (next: Mode[]) => {
    setModes(next);
    const { error } = await supabase.auth.updateUser({ data: { modes: next } });
    setError(error ? "Couldn't save. Try again." : null);
  };

  if (!session) return <View style={ui.root} />;
  return (
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}>
      <View style={styles.me}>
        <View style={styles.face}><Text style={styles.faceText}>{initials(myName(session))}</Text></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.h2} numberOfLines={1}>{myName(session)}</Text>
          <Text style={ui.sub} numberOfLines={1}>{session.user.email}</Text>
        </View>
      </View>

      <View style={styles.box}>
        <Text style={styles.label}>Explore starts with</Text>
        <Text style={styles.sentence}>By <B>{modeWords(modes)}</B></Text>
        <ModePicker modes={modes} onModes={save} />
        {error && <Text style={ui.sub}>{error}</Text>}
      </View>

      <Pressable onPress={() => Linking.openSettings()} style={styles.row} accessibilityRole="button" accessibilityHint="Opens Settings">
        <Text style={[ui.bold, { flex: 1 }]}>Location</Text>
        {located !== undefined && <Text style={ui.sub}>{located ? 'On' : 'Off'}</Text>}
        <Icon name="chevron-right" size={20} color={colors.muted} />
      </Pressable>

      <Pressable onPress={() => supabase.auth.signOut({ scope: 'local' })} style={[ui.ghost, { borderColor: colors.line }]} accessibilityRole="button">
        <Text style={ui.ghostText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 24, gap: 20 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  face: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontSize: 22, fontWeight: '700', color: colors.white },
  box: { borderRadius: 20, backgroundColor: colors.field, padding: 16, gap: 14 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.muted },
  sentence: { fontSize: 20, lineHeight: 26, color: colors.muted },
  row: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: colors.line },
});
