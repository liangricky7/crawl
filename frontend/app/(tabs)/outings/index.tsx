import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { fetchPlace, placeCache } from '../../../src/api';
import { names, places } from '../../../src/format';
import { useSession } from '../../../src/auth';
import { Outing, deleteOuting, endOuting, getOutings, leaveOuting, renameOuting, setNextOrigin, startOuting } from '../../../src/outings';
import { colors, ui } from '../../../src/theme';

// Now (the live outing) and Past. Stop names show only for places loaded this session, like My Lists.
const stopName = (id: string, i: number) => placeCache.get(id)?.name ?? `Stop ${i + 1}`;
// "with Sam and Kim" (everyone else in the group), or nothing when it's just you
const others = (o: Outing, me?: string) => {
  const n = o.members.filter(m => m.user_id !== me).map(m => m.name);
  return n.length ? ` with ${names(n)}` : '';
};

export default function OutingsScreen() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.user.id;
  const [outings, setOutings] = useState<Outing[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => getOutings().then(o => { setOutings(o); setError(null); }, () => setError("Couldn't load your outings. Reopen the tab to try again."));
  useFocusEffect(useCallback(() => { load(); }, [])); // Go Here Next adds stops from other tabs
  const run = (f: () => Promise<unknown>) => f().then(load, () => setError("Couldn't save that. Try again."));

  const mine = (o: Outing) => o.user_id === me;
  const open = (o: Outing) => router.push({ pathname: '/outings/[id]', params: { id: o.id, name: o.name } });
  // members can only leave; the owner renames, ends or deletes (for everyone)
  const leave = (o: Outing) => Alert.alert(`Leave "${o.name}"?`, "It's removed from your outings. Rejoin with its code while it's live.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Leave', style: 'destructive', onPress: () => run(() => leaveOuting(o.id)) },
  ]);
  const edit = (o: Outing) => !me ? undefined : !mine(o) ? leave(o) : Alert.alert(o.name, undefined, [
    { text: 'Rename', onPress: () => Alert.prompt('Rename outing', undefined, name => name?.trim() && run(() => renameOuting(o.id, name)), 'plain-text', o.name) },
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert(`Delete "${o.name}"?`, o.members.length > 1 ? 'It goes for everyone in the group.' : undefined, [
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
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24 }]}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>{/* pull for the group's latest stops */}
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
          accessibilityRole="button" accessibilityHint={mine(live) ? 'Long-press to rename or delete' : 'Long-press to leave'}>
          <View>
            <Text style={styles.h2}>{live.name}</Text>
            <Text style={ui.sub}>Started {new Date(live.started_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{others(live, me)}</Text>
          </View>
          {live.stops.length === 0 && <Text style={ui.sub}>Find a spot in Explore and tap Go Here Next on its page. Invite friends from Group on the map.</Text>}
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
            {/* with a group, the next stop is a vote */}
            {live.members.length > 1 ? (
              <Pressable onPress={() => router.navigate('/vote')} style={[ui.cta, { flex: 1 }]} accessibilityRole="button">
                <Text style={ui.ctaText}>Vote on Next Spot</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => findNext(live)} style={[ui.cta, { flex: 1 }]} accessibilityRole="button">
                <Text style={ui.ctaText}>Find Next Spot</Text>
              </Pressable>
            )}
            {me && (
              <Pressable onPress={() => (mine(live) ? end(live) : leave(live))} style={ui.ghost} accessibilityRole="button">
                <Text style={ui.ghostText}>{mine(live) ? 'End' : 'Leave'}</Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      )}

      {past.length > 0 && <Text style={styles.section}>Past</Text>}
      {past.map(o => (
        <Pressable key={o.id} onPress={() => open(o)} onLongPress={() => edit(o)} style={[styles.card, { gap: 4 }]}
          accessibilityRole="button" accessibilityHint={mine(o) ? 'Long-press to rename or delete' : 'Long-press to leave'}>
          <Text style={styles.name}>{o.name}</Text>
          <Text style={ui.sub}>
            {new Date(o.started_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, {places(o.stops.length)}{others(o, me)}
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
