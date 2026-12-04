import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { fetchPlace, photo, placeCache } from '../../../src/api';
import { useSession } from '../../../src/auth';
import { MODE_META } from '../../../src/FilterBar';
import { fastest, metaPrefix, names } from '../../../src/format';
import { breakTie, goHereNext, initials, nameOf, setNextOrigin, tied, vote, winner } from '../../../src/outings';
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
  const n = live?.members.length ?? 1, voted = list.reduce((t, s) => t + s.voters.length, 0);
  const ties = tied(list, n), coin = ties.length === 2;
  // a pick that lands while the sheet is open plays the coin or wheel; one made before it opened just shows.
  // Decided while drawing, not in an effect: the coin reads it once, the moment it appears.
  // Each flip has its own time, so flipping again replays even when it lands on the same spot.
  const opened = useRef<string | null | undefined>(undefined);
  if (live && opened.current === undefined) opened.current = live.tie_flipped_at;
  const play = !!live?.tie_pick && live.tie_flipped_at !== opened.current;
  // the result stays hidden (no highlight, no Go) until the coin lands
  const [landed, setLanded] = useState<string | null>(null);
  const pick = ties.find(s => s.place_id === live?.tie_pick); // only while it's still tied: a vote may have just reopened it
  const flipping = !!pick && play && landed !== live?.tie_flipped_at;
  const picked = flipping ? undefined : pick;
  const leader = picked ?? ((list[0]?.voters.length ?? 0) > (list[1]?.voters.length ?? 0) ? list[0] : undefined); // none while tied
  const mine = list.find(s => me && s.voters.includes(me))?.place_id;
  const owner = !!me && live?.user_id === me;
  const owners = live?.members.find(m => m.user_id === live.user_id)?.name ?? 'The owner';
  // the owner's executive decision: their own pick, else the leader
  const target = flipping ? undefined : picked ?? winner(list, n) ?? (owner ? list.find(s => s.place_id === mine) ?? leader : undefined);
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

      {live && pick && (
        <TieBreak key={live.tie_flipped_at ?? ''} names={ties.map(s => placeCache.get(s.place_id)?.name ?? 'Suggested spot')}
          win={ties.indexOf(pick)} play={play} done={!flipping} onDone={() => setLanded(live.tie_flipped_at)} />
      )}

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
          {owner && ties.length > 0 ? (
            <Pressable onPress={() => act(() => breakTie(live.id, !!pick))} disabled={busy} style={[ui.ghost, { flex: 1, paddingHorizontal: 8 }]}
              accessibilityRole="button" accessibilityHint="Picks one of the tied spots at random for everyone">
              <Text style={[ui.ghostText, { fontSize: 15 }]}>{coin ? (pick ? 'Flip again' : 'Flip a coin') : pick ? 'Spin again' : 'Spin the wheel'}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.dismissTo('/')} style={[ui.ghost, { flex: 1, paddingHorizontal: 8 }]} accessibilityRole="button"
              accessibilityHint="Back to the map to find a spot">
              <Text style={[ui.ghostText, { fontSize: 15 }]}>Suggest a spot</Text>
            </Pressable>
          )}
          {list.length > 0 && (
            <Pressable onPress={go} disabled={!target || busy} style={[ui.cta, { flex: 1.3, paddingHorizontal: 8 }, (!target || busy) && { backgroundColor: colors.muted }]}
              accessibilityRole="button">
              <Text style={[ui.ctaText, { fontSize: 15 }]} numberOfLines={1}>
                {target ? `Go to ${targetPlace?.name ?? 'this spot'}` : flipping ? (coin ? 'Flipping…' : 'Spinning…') : owner ? 'Vote to pick a spot'
                  : voted === n ? `Tied. ${owners} ${coin ? 'flips a coin' : 'spins the wheel'}` : `${voted} of ${n} voted`}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </Sheet>
  );
}

// The owner's tie-break: a coin for two spots, a wheel for more. Every phone takes the same steps and stops on the
// server's pick, so the group watches one result.
function TieBreak({ names, win, play, done, onDone }: { names: string[]; win: number; play: boolean; done: boolean; onDone: () => void }) {
  const coin = names.length === 2;
  const [at, setAt] = useState(play ? 0 : win);
  const turn = useRef(new Animated.Value(0)).current, toss = useRef(new Animated.Value(0)).current;
  const result = `The ${coin ? 'coin' : 'wheel'} picked ${names[win]}`;
  useEffect(() => {
    if (!play) return;
    const steps = names.length * 4 + win; // whole laps, then on to the winner
    const ms = (k: number) => 80 + 420 * (k / steps) ** 3; // slows to a stop
    let k = 0, t: ReturnType<typeof setTimeout>, air = 0, dead = false; // dead: gone (closed, or flipped again)
    for (let i = 1; i <= steps; i++) air += ms(i);
    const finish = () => { onDone(); AccessibilityInfo.announceForAccessibility(result); };
    const tick = () => {
      const d = ms(++k);
      turn.setValue(0);
      Animated.timing(turn, { toValue: 1, duration: d, useNativeDriver: true }).start();
      // the name changes mid-turn, when the coin is edge-on
      t = setTimeout(() => { setAt(k % names.length); t = setTimeout(k < steps ? tick : finish, d / 2); }, d / 2);
    };
    AccessibilityInfo.isReduceMotionEnabled().then(still => {
      if (dead) return;
      if (still) { setAt(win); finish(); return; }
      // the coin goes up fast, then falls and bounces where it lands, flipping all the way
      if (coin) Animated.sequence([
        Animated.timing(toss, { toValue: 1, duration: air * 0.4, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(toss, { toValue: 0, duration: air * 0.6, easing: Easing.bounce, useNativeDriver: true }),
      ]).start();
      tick();
    });
    return () => { dead = true; clearTimeout(t); turn.stopAnimation(); toss.stopAnimation(); };
  }, []);
  const name = <Text style={styles.discText} numberOfLines={3}>{names[at]}</Text>;
  return (
    <View style={styles.tie}>
      {coin ? (
        <View>
          {/* end over end, faked in 2D: a real 3D tilt (rotateX) slices through the sheet on iOS. Its height follows
              the cosine of the turn, and the face darkens as it goes edge-on. */}
          <Animated.View style={[styles.disc, styles.coin, { transform: [
            { translateY: toss.interpolate({ inputRange: [0, 1], outputRange: [0, -56] }) },
            { scaleY: turn.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.71, 0.02, 0.71, 1] }) },
          ] }]}>
            {name}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade,
              { opacity: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.35, 0] }) }]} />
          </Animated.View>
          <Animated.View style={[styles.shadow, { opacity: toss.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.06] }),
            transform: [{ scale: toss.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) }] }]} />
        </View>
      ) : (
        <View style={styles.disc}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.wheel, { transform: [
            { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 / names.length}deg`] }) }] }]} />
          {name}
        </View>
      )}
      <Text style={ui.bold}>{done ? result : coin ? 'Flipping…' : 'Spinning…'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tie: { alignItems: 'center', gap: 10, paddingVertical: 4 },
  disc: { width: 128, height: 128, alignItems: 'center', justifyContent: 'center', padding: 16 },
  coin: { borderRadius: 64, backgroundColor: colors.swatches[0], borderWidth: 5, borderColor: '#E8A917' }, // a darker rim
  shade: { borderRadius: 64, backgroundColor: colors.ink },
  shadow: { alignSelf: 'center', width: 96, height: 12, borderRadius: 48, marginTop: 6, backgroundColor: colors.ink },
  wheel: { borderRadius: 64, borderWidth: 6, borderStyle: 'dashed', borderColor: colors.red },
  discText: { fontSize: 15, fontWeight: '700', color: colors.ink, textAlign: 'center' },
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
