import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ModePicker } from '../../src/FilterBar';
import { defaultModes, supabase, useSession } from '../../src/auth';
import { colors, ui } from '../../src/theme';

// No sign-in screen until v2; the app is signed into the dev account from .env (see src/auth.ts).
export default function AccountScreen() {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);

  const save = async (modes: string[]) => {
    const { error } = await supabase.auth.updateUser({ data: { modes } });
    setError(error ? "Couldn't save. Try again." : null);
  };

  return (
    <View style={[ui.root, styles.body, { paddingTop: insets.top + 24 }]}>
      <Text style={styles.h1}>Account</Text>
      {session ? (
        <>
          <Text style={ui.sub}>Signed in as {session.user.email}</Text>
          <Text style={styles.h2}>Default travel modes</Text>
          <Text style={ui.sub}>Explore starts with these.</Text>
          <ModePicker modes={defaultModes(session)} onModes={save} />
          {error && <Text style={ui.sub}>{error}</Text>}
        </>
      ) : (
        <Text style={ui.sub}>Not signed in. Check EXPO_PUBLIC_DEV_EMAIL and EXPO_PUBLIC_DEV_PASSWORD in .env, then reload.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, gap: 14 },
  h1: { fontSize: 32, fontWeight: '700', color: colors.ink },
  h2: { fontSize: 20, fontWeight: '700', color: colors.ink, marginTop: 12 },
});
