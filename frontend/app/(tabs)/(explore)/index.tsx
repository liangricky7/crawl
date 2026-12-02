import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { LatLng, Marker, Polygon } from 'react-native-maps';
import BottomSheet, { BottomSheetFlatList, BottomSheetTextInput, BottomSheetView } from '@gorhom/bottom-sheet';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { Category, Mode, Place, Shape, fetchIsochrone, searchPlaces } from '../../../src/api';
import { defaultModes, useSession } from '../../../src/auth';
import { FilterBar, MODE_META } from '../../../src/FilterBar';
import { inside } from '../../../src/geo';
import { takeNextOrigin, votingNow } from '../../../src/outings';
import { fastest } from '../../../src/format';
import { PlaceRow } from '../../../src/PlaceRow';
import { colors, shadow, ui } from '../../../src/theme';

const WASH = { fillColor: colors.isoMask, strokeColor: 'transparent', strokeWidth: 0 };
const US_CENTER = { latitude: 39.5, longitude: -98.35, latitudeDelta: 40, longitudeDelta: 40 };
// index 0 = just the handle (full map), 1 = default open, 2 = list fully up.
// The search view sizes itself to its content (dynamic sizing adds that height as index 1).
const PEEK = 36;
const RESULT_SNAPS = [PEEK, '50%', '90%'];
const CATEGORIES: { id: Category; label: string; icon: keyof typeof Icon.glyphMap }[] = [
  { id: 'restaurants', label: 'Restaurants', icon: 'silverware-fork-knife' },
  { id: 'bars', label: 'Bars', icon: 'glass-mug-variant' },
  { id: 'cafes', label: 'Cafés', icon: 'coffee-outline' },
  { id: 'dessert', label: 'Dessert', icon: 'ice-cream' },
];
type Sort = 'closest' | 'latest' | 'cheapest';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'closest', label: 'Closest' }, { id: 'latest', label: 'Open latest' }, { id: 'cheapest', label: 'Cheapest' },
];

// ponytail: box = shapes' bounds padded 10°, enough for any zoom you'd use; go world-sized if users zoom way out
function maskBox(shapes: Shape[]): LatLng[] {
  const pts = shapes.flatMap(s => s.coordinates);
  const lats = pts.map(p => p.latitude), lngs = pts.map(p => p.longitude);
  const n = Math.min(85, Math.max(...lats) + 10), s = Math.max(-85, Math.min(...lats) - 10);
  const e = Math.min(180, Math.max(...lngs) + 10), w = Math.max(-180, Math.min(...lngs) - 10);
  return [{ latitude: n, longitude: w }, { latitude: n, longitude: e }, { latitude: s, longitude: e }, { latitude: s, longitude: w }];
}

// loaded results only; nulls (no price / no close time) go where they make sense
function sorted(places: Place[], sort: Sort) {
  const key = (p: Place) =>
    sort === 'closest' ? fastest(p)?.[1] ?? Infinity
    : sort === 'latest' ? -(p.closesAt ? Date.parse(p.closesAt) : Infinity) // open 24h = latest
    : p.price ?? Infinity;
  return [...places].sort((a, b) => key(a) - key(b));
}

export default function Explore() {
  const map = useRef<MapView>(null);
  const sheet = useRef<BottomSheet>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [pin, setPin] = useState<LatLng | null>(null);
  const session = useSession();
  const [modes, setModes] = useState<Mode[]>(['car']);
  // start from the account's default modes once signed in (Account tab sets them). Keyed on the user only,
  // so editing defaults mid-session doesn't override modes picked here or wipe paid-for results.
  useEffect(() => { setModes(defaultModes(session)); setSearchError(null); }, [session?.user.id]);
  const [minutes, setMinutes] = useState(15);
  const [prices, setPrices] = useState<number[]>([]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // tapping the area's error banner loads it again

  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [places, setPlaces] = useState<Place[] | null>(null); // null = not searched yet
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('closest');
  const [sheetIndex, setSheetIndex] = useState(1);

  // filter pills ride on top of the sheet as it's dragged
  const sheetTop = useSharedValue(0);
  const [rootH, setRootH] = useState(0);
  const pillsStyle = useAnimatedStyle(() => ({ bottom: rootH - sheetTop.value + 12 }));
  // contents follow the sheet's live position: gone only right at the collapsed handle, back the moment it moves up
  const sheetIdx = useSharedValue(1);
  const contentStyle = useAnimatedStyle(() => ({ opacity: interpolate(sheetIdx.value, [0, 0.1], [0, 1], Extrapolation.CLAMP) }));

  const origin = pin ?? me;
  // Go Here Next / Find Next Spot (outings) hand over where the next search starts
  // and the group's vote on the next stop, if one's going
  const [voting, setVoting] = useState(0);
  useFocusEffect(useCallback(() => {
    const o = takeNextOrigin();
    if (o) setPin(o);
    votingNow().then(setVoting, () => {});
  }, []));
  const list = useMemo(() => (places ? sorted(places, sort) : []), [places, sort]);

  // where you are: on open, and again whenever the app comes back to the front (you walked to the next stop, or
  // turned location on in Settings). Only the first check asks for permission or shows an error; a move under
  // ~100 m keeps the current area and results.
  useEffect(() => {
    const locate = async (first: boolean) => {
      const { status } = await (first ? Location.requestForegroundPermissionsAsync() : Location.getForegroundPermissionsAsync());
      if (status !== 'granted') return first && setError('Location is off. Long-press the map to pick a start point.');
      const { coords: c } = await Location.getCurrentPositionAsync({});
      setMe(m => (m && Math.hypot(m.latitude - c.latitude, m.longitude - c.longitude) < 0.001 ? m : { latitude: c.latitude, longitude: c.longitude }));
    };
    locate(true).catch(() => setError("Couldn't get your location. Long-press the map to pick a start point."));
    const sub = AppState.addEventListener('change', s => { if (s === 'active') locate(false).catch(() => {}); });
    return () => sub.remove();
  }, []);

  // frame the reachable area; before one loads, just center on the start point
  const fit = (s: Shape[]) => {
    const pts = s.flatMap(x => x.coordinates);
    if (pts.length) map.current?.fitToCoordinates(pts, { edgePadding: { top: 80, right: 40, bottom: 360, left: 40 }, animated: true });
    else if (origin) map.current?.animateToRegion({ ...origin, latitudeDelta: 0.05, longitudeDelta: 0.05 });
  };

  useEffect(() => {
    if (!origin) return;
    const ctrl = new AbortController();
    // debounce so tapping the stepper doesn't fire a request per tap; loading from the start, so a search
    // in the meantime doesn't use (or cache under) the old area
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const next = await fetchIsochrone(origin, minutes, modes, ctrl.signal);
        setShapes(next);
        setError(null);
        fit(next);
      } catch {
        if (!ctrl.signal.aborted) {
          setShapes([]); // don't leave the old origin's area looking current
          setError("Couldn't load the travel area. Tap to try again.");
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [origin?.latitude, origin?.longitude, minutes, modes.join(), retry]);

  // results belong to the area + price they were searched with; searching again is a tap (it costs money).
  // The run counter drops a late response for inputs that have since changed.
  const searchRun = useRef(0);
  useEffect(() => { searchRun.current++; setPlaces(null); setSearchError(null); }, [origin?.latitude, origin?.longitude, minutes, modes.join(), prices.join()]);

  const search = async () => {
    if (!session || !origin || searching) return; // tabs only show signed in; search is billed
    setSearching(true);
    setSearchError(null);
    const run = searchRun.current;
    try {
      const next = await searchPlaces(origin, minutes, modes, loading ? null : shapes, { query, categories, prices });
      if (run !== searchRun.current) return;
      setPlaces(next);
      setSort('closest');
      sheet.current?.snapToIndex(1);
    } catch (e) {
      if (run === searchRun.current) setSearchError((e as { limit?: string }).limit || "Couldn't load spots. Try again.");
    } finally {
      setSearching(false);
    }
  };

  // built only when the area changes: thousands of outline points shouldn't be resent to the map on every keystroke
  const areaLayer = useMemo(() => (
    <>
      {shapes.length > 0 && (
        // wash outside: a big box with every reachable area cut out
        <Polygon coordinates={maskBox(shapes)} holes={shapes.map(s => s.coordinates)} {...WASH} />
      )}
      {shapes.flatMap((s, i) => s.holes.map((h, j) => (
        // unreachable pockets get the wash too, minus any reachable islands sitting inside them
        <Polygon key={`p${i}-${j}`} coordinates={h} {...WASH}
          holes={shapes.filter((o, k) => k !== i && inside(o.coordinates[0], h)).map(o => o.coordinates)} />
      )))}
      {shapes.map((s, i) => (
        <Polygon key={i} coordinates={s.coordinates} holes={s.holes}
          fillColor="transparent" strokeColor={colors.green} strokeWidth={1.5} />
      ))}
    </>
  ), [shapes]);

  const open = (p: Place) => router.push({ pathname: '/place/[id]', params: { id: p.id } });
  const modeWords = modes.map(m => MODE_META[m].label.toLowerCase()).join(' or ');

  return (
    <View style={ui.root} onLayout={e => setRootH(e.nativeEvent.layout.height)}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={US_CENTER}
        showsUserLocation
        showsMyLocationButton={false}
        showsPointsOfInterests={false} // Apple's own place icons look tappable but aren't Crawl places
        pitchEnabled={false} // flat 2D only, always north-up
        rotateEnabled={false}
        onLongPress={e => setPin(e.nativeEvent.coordinate)}
      >
        {areaLayer}
        {pin && <Marker coordinate={pin} pinColor={colors.green} />}
        {list.map((p, i) => (
          <Marker key={`${p.id}-${i}`} coordinate={p.location} onPress={() => open(p)} accessibilityLabel={`${i + 1}. ${p.name}`}
            tracksViewChanges={false}>
            <View style={styles.pin}><Text style={styles.pinText}>{i + 1}</Text></View>
          </Marker>
        ))}
      </MapView>

      <Pressable onPress={() => router.push('/group')} style={styles.group} accessibilityRole="button" accessibilityLabel="Group: invite or join">
        <Icon name="account-plus-outline" size={22} color={colors.ink} />
        <Text style={ui.bold}>Group</Text>
      </Pressable>

      {voting > 0 && (
        <Pressable onPress={() => router.push('/vote')} style={styles.voting} accessibilityRole="button">
          <Text style={ui.bold}>Picking what's next</Text>
          <View style={styles.voteBtn}><Text style={styles.voteText}>Vote</Text></View>
        </Pressable>
      )}

      {error && !loading && (
        <Pressable onPress={() => setRetry(r => r + 1)} disabled={!origin} style={styles.banner} accessibilityRole={origin ? 'button' : undefined}>
          <Text style={styles.bannerText}>{error}</Text>
        </Pressable>
      )}

      {!(places && sheetIndex === 2) && (
        <Animated.View style={[styles.pills, pillsStyle]} pointerEvents="box-none">
          <FilterBar
            loading={loading}
            modes={modes} onModes={setModes}
            minutes={minutes} onMinutes={setMinutes}
            prices={prices} onPrices={setPrices}
            originIsPin={!!pin} onUseMyLocation={me ? () => setPin(null) : undefined} // no location = no start point to go back to
            onRecenter={() => fit(shapes)}
          />
        </Animated.View>
      )}

      <BottomSheet
        ref={sheet}
        index={1}
        snapPoints={places ? RESULT_SNAPS : [PEEK]}
        enableDynamicSizing={!places}
        animatedPosition={sheetTop}
        animatedIndex={sheetIdx}
        onChange={setSheetIndex}
        backgroundStyle={styles.sheet}
        handleIndicatorStyle={{ backgroundColor: colors.muted }}
        keyboardBehavior="interactive"
      >
        {places ? (
          <BottomSheetFlatList
            data={list}
            windowSize={3} initialNumToRender={6} // each row's thumbnail is a billed photo call: mount only what's near the screen
            style={contentStyle}
            keyExtractor={(p: Place) => p.id}
            contentContainerStyle={styles.listBody}
            ListHeaderComponent={
              <View style={{ gap: 10, marginBottom: 6 }}>
                <View style={styles.headRow}>
                  <Pressable onPress={() => { setPlaces(null); sheet.current?.snapToIndex(1); }} hitSlop={10}
                    accessibilityRole="button" accessibilityLabel="Back to search">
                    <Icon name="chevron-left" size={30} color={colors.ink} />
                  </Pressable>
                  <Text style={styles.h1}>{places.length} {places.length === 1 ? 'spot' : 'spots'}</Text>
                </View>
                <Text style={ui.sub}>Open now, within {minutes} min by {modeWords}</Text>
                <View style={styles.chips}>
                  {SORTS.map(s => (
                    <Pressable key={s.id} onPress={() => setSort(s.id)} style={[styles.chip, sort === s.id && ui.on]}
                      accessibilityRole="button" accessibilityState={{ selected: sort === s.id }}>
                      <Text style={[styles.chipText, sort === s.id && { color: colors.cream }]}>{s.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            }
            ListEmptyComponent={<Text style={ui.sub}>No open spots found. Try more time, another mode, or another category.</Text>}
            ListFooterComponent={places.length ? <Text style={[ui.google, { marginTop: 12 }]}>Google Maps</Text> : undefined}
            renderItem={({ item: p, index }: { item: Place; index: number }) => (
              <PlaceRow p={p} onPress={() => open(p)}
                badge={<View style={[styles.pin, styles.rowNum]}><Text style={styles.pinText}>{index + 1}</Text></View>} />
            )}
          />
        ) : (
          <BottomSheetView>
            <Animated.View style={[styles.sheetBody, contentStyle]}>
              <View style={styles.searchBox}>
                <Icon name="magnify" size={24} color={colors.muted} />
                <BottomSheetTextInput
                  value={query} onChangeText={setQuery} onSubmitEditing={search} returnKeyType="search" maxLength={100}
                  placeholder="Search a place or category" placeholderTextColor={colors.muted} style={styles.input}
                />
              </View>
              {categories.length > 0 && (
                // picked categories get their own row so they're all visible at a glance
                <View style={[styles.chips, { flexWrap: 'wrap' }]}>
                  {categories.map(id => {
                    const c = CATEGORIES.find(x => x.id === id)!;
                    return (
                      <Pressable key={id} onPress={() => setCategories(categories.filter(x => x !== id))} style={[styles.chip, ui.on]}
                        accessibilityRole="button" accessibilityLabel={`Remove ${c.label}`}>
                        <Icon name={c.icon} size={18} color={colors.cream} />
                        <Text style={[styles.chipText, { color: colors.cream, fontWeight: '600' }]}>{c.label}</Text>
                        <Icon name="close-circle" size={18} color={colors.cream} />
                      </Pressable>
                    );
                  })}
                  {categories.length > 1 && (
                    <Pressable onPress={() => setCategories([])} style={styles.clear} hitSlop={8} accessibilityRole="button">
                      <Text style={[styles.chipText, { fontWeight: '600' }]}>Clear all</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {categories.length < CATEGORIES.length && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {CATEGORIES.filter(c => !categories.includes(c.id)).map(c => (
                    <Pressable key={c.id} onPress={() => setCategories([...categories, c.id])} style={styles.chip}
                      accessibilityRole="button" accessibilityLabel={`Add ${c.label}`}>
                      <Icon name={c.icon} size={18} color={colors.ink} />
                      <Text style={styles.chipText}>{c.label}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {searchError && <Text style={ui.sub}>{searchError}</Text>}
              <Pressable onPress={search} disabled={!origin || searching} style={[ui.cta, !origin && { opacity: 0.5 }]}
                accessibilityRole="button" accessibilityLabel={searching ? 'Searching' : undefined}>
                {searching ? <ActivityIndicator color={colors.cream} /> : <Text style={ui.ctaText}>Show All Spots</Text>}
              </Pressable>
            </Animated.View>
          </BottomSheetView>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    position: 'absolute', top: 60, right: 16, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.white, borderRadius: 22, paddingHorizontal: 16, height: 44, ...shadow,
  },
  voting: {
    position: 'absolute', top: 60, left: 16, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.white, borderRadius: 22, paddingLeft: 16, paddingRight: 4, height: 44, ...shadow,
  },
  voteBtn: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.green, justifyContent: 'center' },
  voteText: { color: colors.cream, fontSize: 15, fontWeight: '700' },
  banner: {
    position: 'absolute', top: 116, alignSelf: 'center', maxWidth: '90%',
    backgroundColor: colors.cream, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, ...shadow,
  },
  bannerText: { color: colors.ink, fontSize: 14, textAlign: 'center' },
  pills: { position: 'absolute', left: 16, right: 16 },
  pin: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: colors.green, borderWidth: 2, borderColor: colors.cream,
    alignItems: 'center', justifyContent: 'center',
  },
  pinText: { color: colors.cream, fontWeight: '700', fontSize: 13 },
  sheet: { backgroundColor: colors.cream, borderRadius: 24 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 20, gap: 12 }, // bottom gap = side margin
  listBody: { paddingHorizontal: 20, paddingBottom: 24 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 14,
    borderRadius: 14, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.white,
  },
  input: { flex: 1, fontSize: 17, color: colors.ink },
  chips: { flexDirection: 'row', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14,
    borderRadius: 12, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white,
  },
  clear: { height: 40, justifyContent: 'center', paddingHorizontal: 4 },
  chipText: { fontSize: 15, color: colors.ink },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -8 },
  h1: { fontSize: 30, fontWeight: '700', color: colors.ink },
  rowNum: { position: 'absolute', top: -8, left: -8 },
});
