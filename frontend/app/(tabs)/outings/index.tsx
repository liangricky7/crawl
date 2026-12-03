import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { fetchPlace, placeCache } from '../../../src/api';
import { names, stops } from '../../../src/format';
import { useSession } from '../../../src/auth';
import { Outing, deleteOuting, getOutings, isIn, leaveOuting, renameOuting, setNextOrigin } from '../../../src/outings';
import { confirm } from '../../../src/dialog';
import { renameOrDelete } from '../../../src/renameOrDelete';
import { Problem, colors, ui } from '../../../src/theme';

// The live outing up top (its stops and vote live in Explore), then past ones; stop names only if loaded this session
const stopName = (id: string, i: number) => placeCache.get(id)?.name ?? `Stop ${i + 1}`;
const time = (t: string) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
// "With Sam and Kim" (everyone else who came, even if they left early), or "Just you"
const who = (o: Outing, me?: string) => {
  const n = o.everyone.filter(m => m.user_id !== me).map(m => m.name);
  return n.length ? `With ${names(n)}` : 'Just you';
};

export default function OutingsScreen() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.user.id;
  const [outings, setOutings] = useState<Outing[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => getOutings().then(o => { setOutings(o); setError(null); }, () => setError("Couldn't load your outings."));
  useFocusEffect(useCallback(() => { load(); }, [])); // Go Here Next adds stops from other tabs
  const run = (f: () => Promise<unknown>) => f().then(load, () => setError("Couldn't save that."));

  const open = (o: Outing) => router.push({ pathname: '/outings/[id]', params: { id: o.id, name: o.name } });
  // members can only leave; the owner renames or deletes (for everyone)
  const edit = (o: Outing) => !me ? undefined : o.user_id !== me
    ? confirm(`Leave "${o.name}"?`, o === live && o.stops.length ? 'It stays in your History.' : "It's removed from your History.", 'Leave',
      () => run(() => leaveOuting(o.id)))
    : renameOrDelete('outing', o.name, name => run(() => renameOuting(o.id, name)), () => run(() => deleteOuting(o.id)),
      o.members.length > 1 ? 'It goes for everyone in the group.' : undefined);
  // back to Explore, searching from the last stop (one billed Details call if it isn't loaded)
  const toExplore = async (o: Outing) => {
    const last = o.stops.at(-1);
    try {
      if (last) setNextOrigin((placeCache.get(last) ?? await fetchPlace(last)).location);
    } catch {} // Explore just keeps its own start point
    router.navigate('/');
  };

  // one you left early is past for you, ending when you left; an outing with no stops isn't kept
  const live = outings?.find(o => !o.ended_at && isIn(o, me));
  const past = outings?.filter(o => o !== live && o.stops.length) ?? [];
  const end = (o: Outing) => o.ended_at ?? o.everyone.find(m => m.user_id === me)?.left_at ?? o.started_at;
  return (
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>{/* pull for the group's latest stops */}
      <Text style={ui.h1}>History</Text>
      {error && <Problem icon="alert-circle-outline" title={error} body="Check your connection and try again.">
        <Pressable onPress={load} style={ui.cta} accessibilityRole="button"><Text style={ui.ctaText}>Try again</Text></Pressable>
      </Problem>}
      {!outings && !error && <ActivityIndicator color={colors.accent} />}

      {live && (
        <Pressable onPress={() => toExplore(live)} onLongPress={() => edit(live)} style={styles.live} accessibilityRole="button"
          accessibilityHint={live.user_id === me ? 'Long-press to rename or delete' : 'Long-press to leave'}>
          <Icon name="map-marker-path" size={22} color={colors.white} />
          <View style={{ flex: 1 }}>
            <Text style={styles.liveTitle} numberOfLines={1}>{live.name}</Text>
            <Text style={styles.liveSub}>Outing in progress · {live.stops.length ? `${stops(live.stops.length)} so far` : 'no stops yet'}</Text>
          </View>
          <Icon name="chevron-right" size={22} color={colors.white} />
        </Pressable>
      )}

      {outings && !live && !past.length && !error && (
        <Text style={ui.sub}>Your outings show up here. Start one from Group on the Explore map.</Text>
      )}
      {past.map(o => (
        <Pressable key={o.id} onPress={() => open(o)} onLongPress={() => edit(o)} style={styles.card}
          accessibilityRole="button" accessibilityHint={o.user_id === me ? 'Long-press to rename or delete' : 'Long-press to leave'}>
          <Text style={ui.name}>{o.name}</Text>
          <Text style={ui.small}>
            {new Date(o.started_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {time(o.started_at)} to {time(end(o))} · {stops(o.stops.length)}
          </Text>
          {o.stops.some(id => placeCache.has(id)) && <Text style={ui.small} numberOfLines={1}>{o.stops.map(stopName).join(', ')}</Text>}
          <Text style={[ui.small, { color: colors.ink, fontWeight: '600' }]}>{who(o, me)}</Text>
        </Pressable>
      ))}
      {past.length > 0 && <Text style={ui.small}>Long-press an outing to rename, leave or delete it.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  live: { height: 64, borderRadius: 18, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  liveTitle: { fontSize: 15, fontWeight: '700', color: colors.white },
  liveSub: { fontSize: 12, color: colors.dimOnInk },
  card: { padding: 14, gap: 3, borderRadius: 18, borderWidth: 1.5, borderColor: colors.line },
});
