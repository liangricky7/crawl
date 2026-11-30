import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { fetchPlace, placeCache } from '../../../src/api';
import { places } from '../../../src/format';
import { Outing, deleteOuting, endOuting, getOutings, renameOuting, setNextOrigin, startOuting } from '../../../src/outings';
import { colors, ui } from '../../../src/theme';

// Now (the live outing) and Past. Stop names show only for places loaded this session, like My Lists.
const stopName = (id: string, i: number) => placeCache.get(id)?.name ?? `Stop ${i + 1}`;

export default function OutingsScreen() {
  const insets = useSafeAreaInsets();
  const [outings, setOutings] = useState<Outing[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => getOutings().then(o => { setOutings(o); setError(null); }, () => setError("Couldn't load your outings. Reopen the tab to try again."));
  useFocusEffect(useCallback(() => { load(); }, [])); // Go Here Next adds stops from other tabs
  const run = (f: () => Promise<unknown>) => f().then(load, () => setError("Couldn't save that. Try again."));

  const open = (o: Outing) => router.push({ pathname: '/outings/[id]', params: { id: o.id, name: o.name } });
  const edit = (o: Outing) => Alert.alert(o.name, undefined, [
    { text: 'Rename', onPress: () => Alert.prompt('Rename outing', undefined, name => name?.trim() && run(() => renameOuting(o.id, name)), 'plain-text', o.name) },
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert(`Delete "${o.name}"?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run(() => deleteOuting(o.id)) },
    ]) },
    { text: 'Cancel', style: 'cancel' },
  ]);
  const end = (o: Outing) => Alert.alert('End this outing?', 'It moves to Past.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'End', onPress: () => run(() => endOuting(o.id)) },
  ]);
  // search from the last stop (one billed Details call if it isn't loaded), or from wherever Explore is
  const findNext = async (o: Outing) => {
    const last = o.stops.at(-1);
    try {
      if (last) setNextOrigin((placeCache.get(last) ?? await fetchPlace(last)).location);
    } catch {} // Explore just keeps its own start point
    // ponytail: if Explore was left on a place page, this stacks a second map on it; pop Explore to top on blur if that bites
    router.navigate('/');
  };

  const live = outings?.find(o => !o.ended_at);
  const past = outings?.filter(o => o.ended_at) ?? [];
  return (
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24 }]}>
      <Text style={ui.h1}>Outings</Text>
      {error && <Text style={ui.sub}>{error}</Text>}
      {!outings && !error && <ActivityIndicator color={colors.green} />}

      {outings && <Text style={styles.section}>Now</Text>}
      {outings && !live && (
        <View style={[styles.card, styles.empty]}>
          <Text style={styles.h2}>No outing right now</Text>
          <Pressable onPress={() => run(startOuting)} style={[ui.cta, { paddingHorizontal: 28 }]} accessibilityRole="button">
            <Text style={ui.ctaText}>Start an Outing</Text>
          </Pressable>
        </View>
      )}
      {live && (
        <Pressable onPress={() => open(live)} onLongPress={() => edit(live)} style={[styles.card, styles.live]}
          accessibilityRole="button" accessibilityHint="Long-press to rename or delete">
          <View>
            <Text style={styles.h2}>{live.name}</Text>
            <Text style={ui.sub}>Started {new Date(live.started_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text>
          </View>
          {live.stops.length === 0 && <Text style={ui.sub}>Find a spot in Explore and tap Go Here Next on its page.</Text>}
          {live.stops.map((id, i) => {
            const here = i === live.stops.length - 1;
            return (
              <View key={id} style={styles.stop}>
                <View style={[styles.dot, here && ui.on]} />
                <Text style={[ui.bold, { flex: 1 }]} numberOfLines={1}>{stopName(id, i)}</Text>
                <Text style={ui.sub}>{here ? "You're here" : 'Been'}</Text>
              </View>
            );
          })}
          <View style={styles.buttons}>
            <Pressable onPress={() => findNext(live)} style={[ui.cta, { flex: 1 }]} accessibilityRole="button">
              <Text style={ui.ctaText}>Find Next Spot</Text>
            </Pressable>
            <Pressable onPress={() => end(live)} style={ui.ghost} accessibilityRole="button">
              <Text style={ui.ghostText}>End</Text>
            </Pressable>
          </View>
        </Pressable>
      )}

      {past.length > 0 && <Text style={styles.section}>Past</Text>}
      {past.map(o => (
        <Pressable key={o.id} onPress={() => open(o)} onLongPress={() => edit(o)} style={[styles.card, { gap: 4 }]}
          accessibilityRole="button" accessibilityHint="Long-press to rename or delete">
          <Text style={styles.name}>{o.name}</Text>
          <Text style={ui.sub}>
            {new Date(o.started_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, {places(o.stops.length)}
          </Text>
          {o.stops.some(id => placeCache.has(id)) && (
            <Text style={ui.sub} numberOfLines={1}>{o.stops.map(stopName).join(', ')}</Text>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, gap: 12 },
  section: { fontSize: 17, fontWeight: '600', color: colors.muted, marginTop: 8 },
  h2: { fontSize: 22, fontWeight: '700', color: colors.ink },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  card: { padding: 18, borderRadius: 16, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white },
  empty: { alignItems: 'center', gap: 14, borderStyle: 'dashed', borderColor: colors.muted, backgroundColor: 'transparent', paddingVertical: 28 },
  live: { gap: 12, borderWidth: 2, borderColor: colors.ink },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.green, backgroundColor: colors.white },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
