import { Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { colors, shadow } from './theme';

// floating round back button, top-left over a screen's content
export function BackButton() {
  const insets = useSafeAreaInsets();
  return (
    <Pressable onPress={() => router.back()} style={[styles.round, { top: insets.top + 8 }]}
      accessibilityRole="button" accessibilityLabel="Back">
      <Icon name="chevron-left" size={28} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    position: 'absolute', left: 16, width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', ...shadow,
  },
});
