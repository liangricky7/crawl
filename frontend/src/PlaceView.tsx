import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LatLng } from 'react-native-maps';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Mode, fetchPlace, photo, placeCache } from './api';
import { removePlace } from './lists';
import { Outing, Suggestion, getLiveVote, goHereNext, initials, nameOf, removeStop, suggest, unsuggest } from './outings';
import { useSession } from './auth';
import { MODE_META } from './FilterBar';
import { fastest, metaPrefix, openLabel } from './format';
import { SaveSheet } from './SaveSheet';
import { colors, ui } from './theme';

// Apple Maps dirflg: d = drive, w = walk, r = transit (no bike flag; Maps picks)
const DIRFLG: Partial<Record<Mode, string>> = { car: 'd', walk: 'w', bus: 'r' };

// A place's details: Explore shows them in its sheet over the map; Lists, History and the vote sheet as their own page.
// list / outing: opened from that list or outing's places. onGoHere: after Go here next (search from there next);
// onSuggested: after it went up for (or came off) the group's vote. onRemoved: after it left its list or outing.
export function PlaceView({ id, list, outing, onGoHere, onSuggested, onRemoved }: {
  id: string; list?: string; outing?: string; onGoHere: (at: LatLng) => void; onSuggested: () => void; onRemoved: () => void;
}) {
  // from this session's searches, or (a saved place opened from My Lists) one billed Details call
  const [p, setP] = useState(() => placeCache.get(id));
  const [failed, setFailed] = useState<number | null>(null); // HTTP status, 0 = no answer
  useEffect(() => { if (!p) fetchPlace(id).then(setP, e => setFailed(e.status ?? 0)); }, [id]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [going, setGoing] = useState<'busy' | 'failed' | null>(null);
  const [suggesting, setSuggesting] = useState<string | null>(null); // 'busy', or why it failed
  // solo: Go Here Next. In a group the vote picks the next stop: members suggest, the owner can do both (their call)
  const me = useSession()?.user.id;
  const [group, setGroup] = useState<Outing | null>(); // undefined while loading: no buttons yet
  const [pick, setPick] = useState<Suggestion>(); // this place, if it's up for the vote
  useEffect(() => {
    getLiveVote().then(({ outing, picks }) => {
      setPick(picks.find(s => s.place_id === id));
      setGroup(outing); // with the vote, so the button doesn't flash Suggest first
    }, () => setGroup(null));
  }, [id]); // the database still guards Go Here Next
  const others = group?.members.filter(m => m.user_id !== me) ?? [];
  const inGroup = others.length > 0;
  const [shown, setShown] = useState(2); // photos loaded so far: each one is a billed Photo call
  const [hoursOpen, setHoursOpen] = useState(false);

  if (!p) return (
    <View style={styles.center}>
      {failed === null && <ActivityIndicator color={colors.accent} />}
      {failed === 404 ? <Text style={ui.sub}>Google no longer lists this place.</Text>
        : failed !== null && <Text style={ui.sub}>Couldn't load this place. Try again later.</Text>}
      {failed === 404 && (list || outing) && (
        <Pressable onPress={() => (list ? removePlace(list, id) : removeStop(outing!, id)).then(onRemoved, () => Alert.alert("Couldn't remove it. Try again."))} hitSlop={8}>
          <Text style={ui.bold}>Remove from this {list ? 'list' : 'outing'}</Text>
        </Pressable>
      )}
    </View>
  );

  const directions = () => {
    const f = fastest(p);
    const flg = f && DIRFLG[f[0]];
    const { latitude, longitude } = p.location;
    Linking.openURL(`https://maps.apple.com/?daddr=${latitude},${longitude}&q=${encodeURIComponent(p.name)}${flg ? `&dirflg=${flg}` : ''}`);
  };

  // adds this place to the live outing (starting one if needed); the next search starts from here
  const next = () => {
    setGoing('busy');
    goHereNext(id, inGroup ? group!.id : undefined) // solo: a fresh outing if you've ended yours
      .then(() => { setGoing(null); onGoHere(p.location); }, () => setGoing('failed'));
  };

  // puts it up for the group's vote, or takes your suggestion back
  const mine = pick?.by === me;
  const toGroup = () => {
    setSuggesting('busy');
    (mine ? unsuggest : suggest)(group!.id, id).then(() => { setSuggesting(null); onSuggested(); },
      e => setSuggesting(e.message));
  };

  const min = (Object.entries(p.minutes) as [Mode, number][]).sort((a, b) => a[1] - b[1]);
  const save = (size: number) => (
    <Pressable onPress={() => setSaving(true)} style={[styles.outline, { width: size, height: size }]} accessibilityRole="button"
      accessibilityLabel={saved ? 'Saved. Change lists' : 'Save to a list'}>
      <Icon name={saved ? 'bookmark' : 'bookmark-outline'} size={22} color={colors.ink} />
    </Pressable>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text style={styles.h1}>{p.name}</Text>
        <Text style={ui.sub}>{metaPrefix(p)}<Text style={ui.bold}>{openLabel(p)}</Text></Text>
      </View>

      <View style={styles.chips}>
        {min.map(([m, n], i) => (
          <View key={m} style={[styles.chip, i === 0 && ui.on]}>
            <Text style={[styles.chipText, i === 0 && { color: colors.bg }]}>{n} min {MODE_META[m].label.toLowerCase()}</Text>
          </View>
        ))}
      </View>

      {/* in a group the vote picks the next stop, so Suggest leads; on your own, Directions does */}
      {inGroup && pick && (
        <Pressable onPress={toGroup} disabled={!mine || suggesting === 'busy'} style={ui.ghost} accessibilityRole="button"
          accessibilityHint={mine ? 'Takes it off the vote, with any votes for it' : undefined}>
          {suggesting === 'busy' ? <ActivityIndicator color={colors.ink} /> : <>
            <Icon name="check" size={20} color={colors.ink} />
            <Text style={ui.ghostText}>{mine ? 'Suggested · Take it back' : `Suggested by ${nameOf(group!.members, pick.by) ?? 'someone who left'}`}</Text>
          </>}
        </Pressable>
      )}
      {inGroup && !pick && (
        <Pressable onPress={toGroup} disabled={suggesting === 'busy'} style={[ui.cta, styles.row]} accessibilityRole="button"
          accessibilityHint="Your group votes on it for the next stop">
          {suggesting === 'busy' ? <ActivityIndicator color={colors.bg} /> : <>
            <View style={styles.row}>
              {others.slice(0, 3).map((m, i) => (
                <View key={m.user_id} style={[styles.face, { backgroundColor: colors.faces[i % 2] }, i > 0 && { marginLeft: -8 }]}>
                  <Text style={styles.faceText}>{initials(m.name)}</Text>
                </View>
              ))}
            </View>
            <Text style={ui.ctaText}>Suggest to the group</Text>
          </>}
        </Pressable>
      )}
      <View style={styles.row}>
        <Pressable onPress={directions} style={[inGroup ? styles.outline : ui.cta, styles.row, { flex: 1, height: inGroup ? 48 : 56 }]} accessibilityRole="button">
          <Icon name="navigation-variant-outline" size={20} color={inGroup ? colors.ink : colors.bg} />
          <Text style={inGroup ? ui.bold : ui.ctaText}>Directions</Text>
        </Pressable>
        {save(inGroup ? 48 : 56)}
      </View>
      {group !== undefined && (!inGroup || group?.user_id === me) && (
        <Pressable onPress={next} disabled={going === 'busy'} style={ui.ghost} accessibilityRole="button"
          accessibilityHint={inGroup ? 'Skips the vote: adds it to the outing for everyone' : 'Adds it to your outing and searches from here next'}>
          {going === 'busy' ? <ActivityIndicator color={colors.ink} /> : <>
            <Icon name="map-marker-plus-outline" size={20} color={colors.ink} />
            <Text style={ui.ghostText}>Go here next</Text>
          </>}
        </Pressable>
      )}
      {going === 'failed' && <Text style={ui.sub}>Couldn't add it to your outing. Try again.</Text>}
      {suggesting && suggesting !== 'busy' && <Text style={ui.sub}>{suggesting}</Text>}

      {p.photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}
          onScroll={e => { const x = e.nativeEvent.contentOffset.x; if (x > (shown - 2) * 158) /* photo width + gap */ setShown(n => Math.min(n + 1, p.photos.length)); }}
          scrollEventThrottle={200}>
          {p.photos.map((ph, i) => (
            <View key={ph.name} style={styles.photo}>
              {i < shown && <Image source={photo(ph.name, 400)} style={StyleSheet.absoluteFill} />}
              {i < shown && ph.author && <Text style={styles.credit}>Photo: {ph.author}</Text>}
            </View>
          ))}
        </ScrollView>
      )}

      <View>
        <Pressable onPress={() => setHoursOpen(!hoursOpen)} style={styles.line}
          accessibilityRole="button" accessibilityState={{ expanded: hoursOpen }}>
          <Icon name="clock-outline" size={20} color={colors.ink} />
          <Text style={[ui.bold, { flex: 1, fontSize: 15 }]}>Hours</Text>
          <Text style={ui.small}>{openLabel(p)}</Text>
          <Icon name={hoursOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
        </Pressable>
        {hoursOpen && p.hours.map(h => <Text key={h} style={[ui.small, { paddingLeft: 32, paddingBottom: 6 }]}>{h}</Text>)}
        {p.address && (
          <View style={styles.line}>
            <Icon name="map-marker-outline" size={20} color={colors.ink} />
            <Text style={[ui.small, { flex: 1 }]}>{p.address}</Text>
          </View>
        )}
      </View>
      <View style={[styles.row, { minHeight: 44, alignItems: 'center' }]}>
        {list && (
          <Pressable onPress={() => removePlace(list, id).then(onRemoved, () => Alert.alert("Couldn't remove it. Try again."))} hitSlop={8} accessibilityRole="button">
            <Text style={[ui.bold, { color: colors.red, fontSize: 14 }]}>Remove from this list</Text>
          </Pressable>
        )}
        <Text style={[ui.google, { marginLeft: 'auto' }]}>Google Maps</Text>
      </View>
      {/* the ID it was opened by, which is the one lists store (Google may answer an old ID with a newer one) */}
      <SaveSheet placeId={id} visible={saving} onClose={() => setSaving(false)} onSaved={setSaved} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  h1: { fontSize: 26, fontWeight: '700', color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 36, borderRadius: 18, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: colors.field },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  outline: { borderRadius: 16, borderWidth: 1.5, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  face: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontSize: 10, fontWeight: '700', color: colors.ink },
  photo: { width: 150, height: 110, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.field },
  credit: {
    position: 'absolute', left: 6, bottom: 6, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2,
    backgroundColor: 'rgba(26, 26, 26, 0.6)', color: colors.white, fontSize: 10,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderTopWidth: 1, borderTopColor: colors.line },
});
