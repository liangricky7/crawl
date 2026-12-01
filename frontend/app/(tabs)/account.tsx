import { useEffect, useState } from 'react';
import type { Mode } from '../../src/api';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ModePicker } from '../../src/FilterBar';
import { defaultModes, supabase, useSession } from '../../src/auth';
import { colors, ui } from '../../src/theme';

export default function AccountScreen() {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  // local copy so quick taps build on each other instead of on the last saved value
  const [modes, setModes] = useState(defaultModes(session));
  useEffect(() => setModes(defaultModes(session)), [session?.user.id]);

  const save = async (next: Mode[]) => {
    setModes(next);
    const { error } = await supabase.auth.updateUser({ data: { modes: next } });
    setError(error ? "Couldn't save. Try again." : null);
  };

  return (
    <View style={[ui.root, styles.body, { paddingTop: insets.top + 24 }]}>
      <Text style={styles.h1}>Account</Text>
      {session && (
        <>
          <Text style={ui.sub}>Signed in as {session.user.email}</Text>
          <Text style={styles.h2}>Default travel modes</Text>
          <Text style={ui.sub}>Explore starts with these.</Text>
          <ModePicker modes={modes} onModes={save} />
          {error && <Text style={ui.sub}>{error}</Text>}
          <Pressable onPress={() => supabase.auth.signOut({ scope: 'local' })} style={[ui.ghost, { marginTop: 24 }]} accessibilityRole="button">
            <Text style={ui.ghostText}>Sign Out</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, gap: 14 },
  h1: { fontSize: 32, fontWeight: '700', color: colors.ink },
  h2: { fontSize: 20, fontWeight: '700', color: colors.ink, marginTop: 12 },
});
