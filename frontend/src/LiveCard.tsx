import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { placeCache } from './api';
import { names } from './format';
import { Outing, Suggestion, initials } from './outings';
import { colors, shadow } from './theme';

const DIM = colors.dimOnInk;

// Explore's top card while you're in a group outing: who's in, the last stops, and the vote on the next one.
// ponytail: no Nudge until push notifications; "Waiting on" says who instead
export function LiveCard({ live, picks, me, myInitials }: { live: Outing; picks: Suggestion[]; me?: string; myInitials: string }) {
  const others = live.members.filter(m => m.user_id !== me);
  const voted = new Set(picks.flatMap(s => s.voters));
  const waiting = live.members.filter(m => !voted.has(m.user_id)).map(m => (m.user_id === me ? 'you' : m.name));
  const started = new Date(live.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  // the last two stops; ones this phone never loaded go by number (a billed Details call each to name them)
  const stops = live.stops.map((id, i) => ({ n: i + 1, name: placeCache.get(id)?.name ?? `Stop ${i + 1}` })).slice(-2);

  return (
    <View style={styles.card}>
      <Pressable onPress={() => router.push('/group')} style={styles.row} accessibilityRole="button"
        accessibilityLabel={`${live.name}, with ${names(others.map(m => m.name))}. Open the outing`}>
        <View style={styles.row}>
          {[{ user_id: 'me', name: '' }, ...others.slice(0, 3)].map((m, i) => (
            <View key={m.user_id} style={[styles.face, { backgroundColor: i ? colors.faces[(i - 1) % 2] : colors.white }, i > 0 && { marginLeft: -9 }]}>
              <Text style={styles.faceText}>{i ? initials(m.name) : myInitials}</Text>
            </View>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{live.name}</Text>
          <Text style={styles.dim}>Live · started {started}</Text>
        </View>
        <View style={styles.round}><Icon name="chevron-down" size={22} color={colors.white} /></View>
      </Pressable>

      {stops.length > 0 && (
        <View style={styles.row} accessible accessibilityLabel={`Stops: ${stops.map(s => s.name).join(', ')}. Picking the next one`}>
          {stops.map((s, i) => {
            const here = i === stops.length - 1;
            return (
              <View key={s.n} style={[styles.row, { gap: 6, flexShrink: 1 }]}>
                {i > 0 && <View style={styles.dash} />}
                <View style={[styles.num, here ? { backgroundColor: colors.red, borderColor: colors.red } : null]}>
                  <Text style={[styles.numText, !here && { color: DIM }]}>{s.n}</Text>
                </View>
                <Text style={[styles.stop, here ? { fontWeight: '600' } : { color: DIM }]} numberOfLines={1}>{s.name}</Text>
              </View>
            );
          })}
          <View style={styles.dash} />
          <Text style={[styles.stop, { color: DIM }]}>Next?</Text>
        </View>
      )}

      {picks.length > 0 && (
        <Pressable onPress={() => router.push('/vote')} style={styles.vote} accessibilityRole="button">
          <Text style={styles.voteText}>Vote on the next stop</Text>
          <Text style={styles.count}>{voted.size} of {live.members.length} voted</Text>
          <Icon name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
      )}
      {picks.length > 0 && waiting.length > 0 && <Text style={styles.dim}>Waiting on {names(waiting)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.ink, borderRadius: 22, padding: 12, paddingLeft: 14, gap: 12,
    ...shadow, shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 6 },
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  face: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  title: { fontSize: 16, fontWeight: '600', color: colors.white },
  dim: { fontSize: 13, color: DIM },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.fillOnInk, alignItems: 'center', justifyContent: 'center' },
  num: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: DIM, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 11, fontWeight: '700', color: colors.white },
  stop: { fontSize: 13, color: colors.white, flexShrink: 1 },
  dash: { width: 14, height: 2, backgroundColor: colors.muted },
  vote: {
    height: 44, borderRadius: 14, backgroundColor: colors.white, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  voteText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  count: { fontSize: 13, color: colors.muted },
});
