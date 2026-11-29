import { StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

// placeholder for tabs that land in P2
export function Soon({ title }: { title: string }) {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream, gap: 6 },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 15, color: colors.muted },
});
