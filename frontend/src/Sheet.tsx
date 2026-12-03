import { KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DialogHost } from './dialog';
import { colors } from './theme';

// A card sized to its content over the dimmed screen. Tap outside to close.
// As a route (Group, What's next?) it needs presentation 'containedTransparentModal' (see app/(tabs)/(explore)/_layout.tsx).
// In a <Modal> (SaveSheet) pass onClose: nothing sits under it there, so it also clears the home indicator.
export function Sheet({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  const bottom = useSafeAreaInsets().bottom;
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => (onClose ? onClose() : router.back())} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[sheet.card, styles.sheet, onClose && { paddingBottom: 24 + bottom }]}>
        <View style={[sheet.grabber, { marginBottom: 8 }]} />
        {children}
      </View>
      {/* route sheets and <Modal>s sit above the app's own host, so confirms from in here need one here */}
      <DialogHost />
    </KeyboardAvoidingView>
  );
}

// the round ✕ at the top right of a route sheet
export const Close = () => (
  <Pressable onPress={() => router.back()} style={sheet.close} accessibilityRole="button" accessibilityLabel="Close">
    <Icon name="close" size={22} color={colors.ink} />
  </Pressable>
);

// also used by the dialog card (src/dialog.tsx)
export const sheet = StyleSheet.create({
  card: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.handle },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
});

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 24, gap: 18 },
});
