import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { fetchPlace, photo, placeCache } from '../../../src/api';
import { useSession } from '../../../src/auth';
import { MODE_META } from '../../../src/FilterBar';
import { fastest, metaPrefix, names } from '../../../src/format';
import { Outing, Suggestion, getOutings, getVote, goHereNext, initials, nameOf, setNextOrigin, vote, winner } from '../../../src/outings';
import { Sheet } from '../../../src/Sheet';
import { colors, ui } from '../../../src/theme';

// "What's next?" (docs/design/Group-Vote): the group's suggestions for the next stop, one vote each. Once the vote
// settles anyone can go there, which adds it as a stop and clears the round; the owner can go to their pick any time.
// Opened from Explore's banner, a place's Suggest to Group, or the Outings tab.
export default function VoteSheet() {
  const me = useSession()?.user.id;
  const [live, setLive] = useState<Outing | null>();
  const [list, setList] = useState<Suggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loading = useRef(false), again = useRef(false);

  // re-checks every few seconds while open, like the Group sheet; a failed poll keeps what's showing.
  // A load asked for mid-load runs right after, so your own vote never waits for the next poll.
  const load = async () => {
    if (loading.current) return void (again.current = true);
    loading.current = true;
    try {
      const o = (await getOutings()).find(x => !x.ended_at) ?? null;
      setList(o ? await getVote(o.id) : []);
      setLive(o);
      setError(null);
    } catch {
      setError("Couldn't load the vote. Try again.");
    } finally {
      loading.current = false;
      if (again.current) { again.current = false; load(); }
    }
  };
  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []));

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
    f().then(load, () => setError("Couldn't save that. Try again.")).finally(() => setBusy(false));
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
          <Text style={ui.sub}>One vote each. Suggest spots from their page in Explore.</Text>
        </View>
        <Pressable onPress={() => router.back()} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="close" size={24} color={colors.ink} />
        </Pressable>
      </View>

      {error && <Text style={ui.sub}>{error}</Text>}
      {live === undefined && !error && <ActivityIndicator color={colors.green} />}
      {live === null && <Text style={ui.sub}>Start or join an outing to vote on stops with your group.</Text>}
      {live && list.length === 0 && <Text style={ui.sub}>No suggestions yet. Open a spot and tap Suggest to Group.</Text>}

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
                    <Text style={ui.sub} numberOfLines={1}>
                      {p && metaPrefix(p)}{f ? `${f[1]} min ${MODE_META[f[0]].label.toLowerCase()}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => act(() => vote(live!.id, on ? null : s.place_id))} disabled={busy}
                    style={[styles.vote, on && ui.on]} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${on ? 'Your vote' : 'Vote'}: ${p?.name ?? 'suggested spot'}`}>
                    <Text style={[styles.voteText, on && { color: colors.cream }]}>{on ? 'Your vote' : 'Vote'}</Text>
                  </Pressable>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.fill, { width: `${(100 * s.voters.length) / n}%` }]} />
                </View>
                <View style={styles.row}>
                  {s.voters.map((id, i) => {
                    const m = live?.members.find(x => x.user_id === id);
                    return m && <View key={id} style={[styles.avatar, i > 0 && { marginLeft: -16 }]}><Text style={styles.initials}>{initials(m, me)}</Text></View>;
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
        <Pressable onPress={() => router.dismissTo('/')} style={styles.suggest} accessibilityRole="button" accessibilityHint="Back to the map to find a spot">
          <Text style={ui.ghostText}>+ Suggest a spot</Text>
        </Pressable>
      )}
      {live && list.length > 0 && (
        <Pressable onPress={go} disabled={!target || busy} style={[ui.cta, (!target || busy) && { backgroundColor: colors.muted }]}
          accessibilityRole="button">
          <Text style={ui.ctaText} numberOfLines={1}>
            {target ? `Go to ${targetPlace?.name ?? 'this spot'}` : owner ? 'Vote to pick a spot'
              : voted === n ? `Tied. ${owners} decides` : `${voted} of ${n} voted`}
          </Text>
        </Pressable>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  h1: { fontSize: 30, fontWeight: '700', color: colors.ink },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 14, gap: 10, borderRadius: 18, borderWidth: 1.5, borderColor: colors.hairline, backgroundColor: colors.white },
  lead: { borderWidth: 2.5, borderColor: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.hairline },
  name: { fontSize: 18, fontWeight: '700', color: colors.ink },
  vote: { height: 44, paddingHorizontal: 16, borderRadius: 14, borderWidth: 2, borderColor: colors.green, justifyContent: 'center' },
  voteText: { fontSize: 16, fontWeight: '700', color: colors.green },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.green },
  avatar: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: colors.hairline, borderWidth: 2, borderColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  initials: { fontSize: 11, fontWeight: '700', color: colors.ink },
  suggest: {
    height: 56, borderRadius: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.green,
    alignItems: 'center', justifyContent: 'center',
  },
});
