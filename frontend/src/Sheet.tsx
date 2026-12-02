import { KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

// A card sized to its content over the dimmed screen. Tap outside to close.
// As a route (Group, What's next?) it needs presentation 'containedTransparentModal' (see app/(tabs)/(explore)/_layout.tsx).
// In a <Modal> (SaveSheet) pass onClose: nothing sits under it there, so it also clears the home indicator.
export function Sheet({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  const bottom = useSafeAreaInsets().bottom;
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => (onClose ? onClose() : router.back())} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[styles.sheet, onClose && { paddingBottom: 24 + bottom }]}>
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
