import { StyleSheet, Text, View } from 'react-native';
import { colors, ui } from './theme';

// placeholder for tabs that land in P2
export function Soon({ title }: { title: string }) {
  return (
    <View style={[ui.root, styles.center]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={ui.sub}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink },
});
