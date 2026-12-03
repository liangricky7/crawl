import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { fetchPlace, photo, placeCache } from '../../../src/api';
import { useSession } from '../../../src/auth';
import { MODE_META } from '../../../src/FilterBar';
import { fastest, metaPrefix, names } from '../../../src/format';
import { goHereNext, initials, nameOf, setNextOrigin, vote, winner } from '../../../src/outings';
import { Close, Sheet } from '../../../src/Sheet';
import { refreshLive, useLive } from '../../../src/live';
import { colors, ui } from '../../../src/theme';

// "What's next?": the group's suggestions for the next stop, one vote each. Once the vote
// settles anyone can go there, which adds it as a stop and clears the round; the owner can go to their pick any time.
// Opened from Explore's banner, a place's Suggest to Group, or the Outings tab.
export default function VoteSheet() {
  const me = useSession()?.user.id;
  const { outing: live, picks: list, failed } = useLive(); // votes show as they come in
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // a suggestion this phone hasn't seen yet: one billed Details call, tried once
  const tried = useRef(new Set<string>());
  const [, loaded] = useState(0);
  useEffect(() => {
    for (const { place_id: id } of list) {
      if (placeCache.has(id) || tried.current.has(id)) continue;
      tried.current.add(id);
      fetchPlace(id).then(() => loaded(n => n + 1), () => {});
    }
  }, [list]);

  const act = (f: () => Promise<unknown>) => {
    setBusy(true);
    f().then(() => refreshLive(), () => setError("Couldn't save that. Try again.")).finally(() => setBusy(false));
  };
  const leader = (list[0]?.voters.length ?? 0) > (list[1]?.voters.length ?? 0) ? list[0] : undefined; // none while tied
  const mine = list.find(s => me && s.voters.includes(me))?.place_id;
  const n = live?.members.length ?? 1, voted = list.reduce((t, s) => t + s.voters.length, 0);
  const owner = !!me && live?.user_id === me;
  const owners = live?.members.find(m => m.user_id === live.user_id)?.name ?? 'The owner';
  // the owner's executive decision: their own pick, else the leader
  const target = winner(list, n) ?? (owner ? list.find(s => s.place_id === mine) ?? leader : undefined);
  const targetPlace = target && placeCache.get(target.place_id);
  const go = () => act(async () => {
    await goHereNext(target!.place_id, live!.id);
    if (targetPlace) setNextOrigin(targetPlace.location);
    router.dismissTo('/'); // to the map, which searches from the new stop
  });
  const waiting = live?.members.filter(m => !list.some(s => s.voters.includes(m.user_id))) ?? [];

  return (
    <Sheet>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.h1}>What's next?</Text>
          <Text style={ui.sub}>One vote each. Suggest spots from Explore's results.</Text>
        </View>
        <Close />
      </View>

      {(error || failed) && <Text style={ui.sub}>{error ?? "Couldn't load the vote. Try again."}</Text>}
      {live === undefined && !failed && <ActivityIndicator color={colors.accent} />}
      {live === null && <Text style={ui.sub}>Start or join an outing to vote on stops with your group.</Text>}
      {live && list.length === 0 && <Text style={ui.sub}>No suggestions yet. Search in Explore and tap Suggest on a spot.</Text>}

      {list.length > 0 && (
        <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: 12 }}>
          {list.map(s => {
            const p = placeCache.get(s.place_id);
            const f = p && fastest(p);
            const on = s.place_id === mine;
            const from = live && nameOf(live.members, s.by, me);
            return (
              <View key={s.place_id} style={[styles.card, s === leader && styles.lead]}>
                <View style={styles.row}>
                  {p?.photos[0] ? <Image source={photo(p.photos[0].name, 200)} style={styles.thumb} /> : <View style={styles.thumb} />}
                  <Pressable onPress={() => router.push({ pathname: '/place/[id]', params: { id: s.place_id } })} style={{ flex: 1 }}
                    accessibilityRole="button">
                    <Text style={styles.name} numberOfLines={1}>{p?.name ?? 'Suggested spot'}</Text>
                    <Text style={ui.small} numberOfLines={1}>
                      {p && metaPrefix(p)}{f ? `${f[1]} min ${MODE_META[f[0]].label.toLowerCase()}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => act(() => vote(live!.id, on ? null : s.place_id))} disabled={busy}
                    style={[styles.vote, on && ui.on]} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${on ? 'Your vote' : 'Vote'}: ${p?.name ?? 'suggested spot'}`}>
                    <Text style={[styles.voteText, on && { color: colors.bg }]}>{on ? 'Your vote' : 'Vote'}</Text>
                  </Pressable>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.fill, { width: `${(100 * s.voters.length) / n}%` }]} />
                </View>
                <View style={styles.row}>
                  {s.voters.map((id, i) => {
                    const m = live?.members.find(x => x.user_id === id);
                    return m && <View key={id} style={[styles.avatar, i > 0 && { marginLeft: -8 }]}><Text style={styles.initials}>{initials(m.name)}</Text></View>;
                  })}
                  <Text style={ui.sub}>
                    {s.voters.length ? `${s.voters.length} ${s.voters.length === 1 ? 'vote' : 'votes'}${s === leader ? ', leading' : ''}` : 'No votes yet'}
                    {from && ` · from ${from}`}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {live && list.length > 0 && waiting.length > 0 && (
        <Text style={ui.bold}>Waiting on {names(waiting.map(m => (m.user_id === me ? 'you' : m.name)))}</Text>
      )}
      {/* ponytail: no Nudge until push notifications (P3) */}
      {live && (
        <View style={styles.row}>
          <Pressable onPress={() => router.dismissTo('/')} style={[ui.ghost, { flex: 1, paddingHorizontal: 8 }]} accessibilityRole="button"
            accessibilityHint="Back to the map to find a spot">
            <Text style={[ui.ghostText, { fontSize: 15 }]}>Suggest a spot</Text>
          </Pressable>
          {list.length > 0 && (
            <Pressable onPress={go} disabled={!target || busy} style={[ui.cta, { flex: 1.3, paddingHorizontal: 8 }, (!target || busy) && { backgroundColor: colors.muted }]}
              accessibilityRole="button">
              <Text style={[ui.ctaText, { fontSize: 15 }]} numberOfLines={1}>
                {target ? `Go to ${targetPlace?.name ?? 'this spot'}` : owner ? 'Vote to pick a spot'
                  : voted === n ? `Tied. ${owners} decides` : `${voted} of ${n} voted`}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  h1: { fontSize: 26, fontWeight: '700', color: colors.ink },
  card: { padding: 12, paddingLeft: 14, gap: 8, borderRadius: 16, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.white },
  lead: { borderColor: colors.red },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.field },
  name: { fontSize: 16, fontWeight: '600', color: colors.ink },
  vote: { height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink, justifyContent: 'center' },
  voteText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.red },
  avatar: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: colors.field, borderWidth: 2, borderColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  initials: { fontSize: 10, fontWeight: '700', color: colors.ink },
});
