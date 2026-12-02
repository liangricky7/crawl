import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams, useSegments } from 'expo-router';
import { BackButton } from '../../../../src/BackButton';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Mode, fetchPlace, photo, placeCache } from '../../../../src/api';
import { removePlace } from '../../../../src/lists';
import { goHereNext, liveGroup, removeStop, setNextOrigin, suggest } from '../../../../src/outings';
import { useSession } from '../../../../src/auth';
import { MODE_META } from '../../../../src/FilterBar';
import { fastest, metaPrefix, openLabel } from '../../../../src/format';
import { SaveSheet } from '../../../../src/SaveSheet';
import { colors, ui } from '../../../../src/theme';

// Apple Maps dirflg: d = drive, w = walk, r = transit (no bike flag; Maps picks)
const DIRFLG: Partial<Record<Mode, string>> = { car: 'd', walk: 'w', bus: 'r' };

export default function PlaceScreen() {
  // list / outing: opened from that list or outing's places
  const { id, list, outing } = useLocalSearchParams<{ id: string; list?: string; outing?: string }>();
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
  const [group, setGroup] = useState<Awaited<ReturnType<typeof liveGroup>>>(); // undefined while loading: no buttons yet
  useEffect(() => { liveGroup().then(setGroup, () => setGroup(null)); }, []); // the database still guards Go Here Next
  const inGroup = !!group && group.size > 1;
  const inExplore = useSegments().includes('(explore)'); // this page is also mounted in the Lists and Outings stacks
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const [hoursOpen, setHoursOpen] = useState(false);


  if (!p) return (
    <View style={[ui.root, styles.center]}>
      <BackButton />
      {failed === null && <ActivityIndicator color={colors.green} />}
      {failed === 404 ? <Text style={ui.sub}>Google no longer lists this place.</Text>
        : failed !== null && <Text style={ui.sub}>Couldn't load this place. Try again later.</Text>}
      {failed === 404 && (list || outing) && (
        <Pressable onPress={() => (list ? removePlace(list, id) : removeStop(outing!, id)).then(() => router.back(), () => Alert.alert("Couldn't remove it. Try again."))} hitSlop={8}>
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

  // adds this place to the live outing (starting one if needed) and sends Explore off to search from here
  const next = () => {
    setGoing('busy');
    goHereNext(id, inGroup ? group.id : undefined).then(() => { // solo: a fresh outing if you've ended yours
      setGoing(null);
      setNextOrigin(p.location);
      // back down Explore's stack to the map (it may be under the vote sheet), or switch to Explore from another tab
      if (inExplore) router.dismissTo('/'); else router.navigate('/');
    }, () => setGoing('failed'));
  };

  // puts it up for the group's vote and opens What's next? (switching to Explore from another tab)
  const toGroup = () => {
    setSuggesting('busy');
    // dismissTo reuses the vote sheet if this page was opened from it, else swaps this page for it
    suggest(group!.id, id).then(() => { setSuggesting(null); inExplore ? router.dismissTo('/vote') : router.navigate('/vote'); },
      e => setSuggesting(e.message?.startsWith("You've") ? e.message : "Couldn't suggest it. Try again."));
  };

  return (
    <View style={ui.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ height: 300, backgroundColor: colors.hairline }}>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
            {/* only up to the next photo: each one is a billed Photo call */}
            {p.photos.slice(0, page + 2).map(ph => (
              <View key={ph.name}>
                <Image source={photo(ph.name, 800)} style={{ width, height: 300 }} />
                {ph.author && <Text style={styles.credit}>Photo: {ph.author}</Text>}
              </View>
            ))}
          </ScrollView>
          {p.photos.length > 1 && (
            <View style={styles.dots}>
              {p.photos.map((ph, i) => <View key={ph.name} style={[styles.dot, i === page && styles.dotOn]} />)}
            </View>
          )}
        </View>

        <View style={styles.body}>
          <Text style={styles.h1}>{p.name}</Text>
          <Text style={ui.sub}>{metaPrefix(p)}<Text style={ui.bold}>{openLabel(p)}</Text></Text>

          <View style={styles.pills}>
            {(Object.entries(p.minutes) as [Mode, number][]).map(([m, min]) => (
              <View key={m} style={styles.pill}>
                <Icon name={MODE_META[m].icon} size={20} color={colors.ink} />
                <Text style={ui.bold}>{min} min {MODE_META[m].label.toLowerCase()}</Text>
              </View>
            ))}
          </View>

          <View style={styles.ctaRow}>
            <Pressable onPress={directions} style={[ui.cta, styles.ctaRow, { flex: 1 }]} accessibilityRole="button">
              <Icon name="navigation-variant-outline" size={22} color={colors.cream} />
              <Text style={ui.ctaText}>Directions</Text>
            </Pressable>
            <Pressable onPress={() => setSaving(true)} style={styles.save} accessibilityRole="button"
              accessibilityLabel={saved ? 'Saved. Change lists' : 'Save to a list'}>
              <Icon name={saved ? 'bookmark' : 'bookmark-outline'} size={26} color={colors.green} />
            </Pressable>
          </View>
          {inGroup && (
            <Pressable onPress={toGroup} disabled={suggesting === 'busy'} style={ui.ghost} accessibilityRole="button"
              accessibilityHint="Your group votes on it for the next stop">
              {suggesting === 'busy' ? <ActivityIndicator color={colors.green} /> : <>
                <Icon name="vote-outline" size={22} color={colors.green} />
                <Text style={ui.ghostText}>Suggest to Group</Text>
              </>}
            </Pressable>
          )}
          {group !== undefined && (!inGroup || group.owner === me) && (
            <Pressable onPress={next} disabled={going === 'busy'} style={ui.ghost} accessibilityRole="button"
              accessibilityHint={inGroup ? 'Skips the vote: adds it to the outing for everyone' : 'Adds it to your outing and searches from here next'}>
              {going === 'busy' ? <ActivityIndicator color={colors.green} /> : <>
                <Icon name="map-marker-plus-outline" size={22} color={colors.green} />
                <Text style={ui.ghostText}>Go Here Next</Text>
              </>}
            </Pressable>
          )}
          {going === 'failed' && <Text style={ui.sub}>Couldn't add it to your outing. Try again.</Text>}
          {suggesting && suggesting !== 'busy' && <Text style={ui.sub}>{suggesting}</Text>}

          <View style={styles.card}>
            <Pressable onPress={() => setHoursOpen(!hoursOpen)} style={styles.cardRow}
              accessibilityRole="button" accessibilityState={{ expanded: hoursOpen }}>
              <Icon name="clock-outline" size={24} color={colors.ink} />
              <Text style={[ui.bold, { flex: 1 }]}>Hours</Text>
              <Text style={ui.sub}>{openLabel(p)}</Text>
              <Icon name={hoursOpen ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
            </Pressable>
            {hoursOpen && p.hours.map(h => <Text key={h} style={[ui.sub, { paddingLeft: 50 }]}>{h}</Text>)}
            {p.address && (
              <View style={[styles.cardRow, styles.divider]}>
                <Icon name="map-marker-outline" size={24} color={colors.ink} />
                <Text style={ui.bold}>Address</Text>
                <Text style={[ui.sub, { flex: 1, textAlign: 'right' }]}>{p.address}</Text>
              </View>
            )}
          </View>
          <Text style={ui.google}>Google Maps</Text>
        </View>
      </ScrollView>
      <BackButton />
      {/* the ID it was opened by, which is the one lists store (Google may answer an old ID with a newer one) */}
      <SaveSheet placeId={id} visible={saving} onClose={() => setSaving(false)} onSaved={setSaved} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  credit: {
    position: 'absolute', left: 10, bottom: 10, fontSize: 11, color: colors.white,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3,
  },
  dots: { position: 'absolute', bottom: 14, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.7)' },
  dotOn: { backgroundColor: colors.ink },
  body: { padding: 20, gap: 14 },
  h1: { fontSize: 32, fontWeight: '700', color: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14,
    borderRadius: 20, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white,
  },
  ctaRow: { flexDirection: 'row', gap: 8 },
  save: { width: 56, height: 56, borderRadius: 16, borderWidth: 2, borderColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white, paddingVertical: 4 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.hairline },
});
