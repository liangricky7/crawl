import { KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from './theme';

// A card sized to its content over the dimmed map, tab bar still showing (Group, What's next?). Tap outside to close.
// The route needs presentation 'containedTransparentModal' (see app/(tabs)/(explore)/_layout.tsx).
export function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.3)' },
  sheet: {
    backgroundColor: colors.cream, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 24, paddingTop: 10, paddingBottom: 24, gap: 18,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.muted, marginBottom: 8 },
});
