import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { LatLng, Marker, Polygon } from 'react-native-maps';
import BottomSheet, { BottomSheetFlatList, BottomSheetScrollView, BottomSheetTextInput, BottomSheetView } from '@gorhom/bottom-sheet';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { Category, Mode, Place, Shape, fetchIsochrone, searchPlaces } from '../../../src/api';
import { defaultModes, myName, useSession } from '../../../src/auth';
import { Filters, MODE_META, priceWords } from '../../../src/FilterBar';
import { Outing, Suggestion, getLiveVote, initials, suggest, takeNextOrigin, unsuggest } from '../../../src/outings';
import { fastest, names } from '../../../src/format';
import { PlaceRow } from '../../../src/PlaceRow';
import { PlaceView } from '../../../src/PlaceView';
import { colors, shadow, ui } from '../../../src/theme';

const AREA = 'rgba(217, 52, 43, 0.10)'; // colors.red, faint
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
const label = (id: Category) => CATEGORIES.find(c => c.id === id)!.label;
type Sort = 'closest' | 'latest' | 'cheapest';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'closest', label: 'Closest' }, { id: 'latest', label: 'Open latest' }, { id: 'cheapest', label: 'Cheapest' },
];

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
  const [openId, setOpenId] = useState<string | null>(null); // a result's details, shown in the sheet over the map
  const [editing, setEditing] = useState(true); // Edit / Done: the mode, price and time controls

  // contents follow the sheet's live position: gone only right at the collapsed handle, back the moment it moves up
  const sheetIdx = useSharedValue(1);
  const contentStyle = useAnimatedStyle(() => ({ opacity: interpolate(sheetIdx.value, [0, 0.1], [0, 1], Extrapolation.CLAMP) }));

  const origin = pin ?? me;
  // Go Here Next / Find Next Spot (outings) hand over where the next search starts
  // and the group's vote on the next stop, if one's going
  const [live, setLive] = useState<Outing | null>(null); // its members fill the pill up top
  const [picks, setPicks] = useState<Suggestion[]>([]); // up for the group's vote
  const [suggesting, setSuggesting] = useState<string | null>(null); // the place being suggested
  const loadGroup = () => getLiveVote().then(({ outing, picks }) => { setLive(outing); setPicks(picks); },
    () => { setLive(null); setPicks([]); });
  useFocusEffect(useCallback(() => {
    const o = takeNextOrigin();
    if (o) setPin(o);
    loadGroup();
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
  useEffect(() => { searchRun.current++; setPlaces(null); setOpenId(null); setSearchError(null); }, [origin?.latitude, origin?.longitude, minutes, modes.join(), prices.join()]);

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
  const areaLayer = useMemo(() => shapes.map((s, i) => (
    <Polygon key={i} coordinates={s.coordinates} holes={s.holes} fillColor={AREA} strokeColor={colors.red} strokeWidth={2} lineDashPattern={[6, 5]} />
  )), [shapes]);

  // in the sheet, not its own page, so the map and the reachable area stay in view
  const open = (p: Place) => { setOpenId(p.id); sheet.current?.snapToIndex(1); };
  const modeWords = modes.map(m => MODE_META[m].label.toLowerCase()).join(' or ');
  const what = categories.length ? names(categories.map(label)) : query.trim() || 'Anything';
  const myId = session?.user.id;
  const group = live?.members ?? [];
  const others = group.filter(m => m.user_id !== myId);
  // in a group a result goes up for the vote from its row; 3 suggestions each per round (the database caps it)
  const picksLeft = 3 - picks.filter(s => s.by === myId).length;
  const toVote = (p: Place, back: boolean) => {
    setSuggesting(p.id);
    (back ? unsuggest : suggest)(live!.id, p.id)
      .catch(e => Alert.alert(e.message))
      .finally(() => loadGroup().finally(() => setSuggesting(null))); // refresh after errors too: the round may have moved on
  };
  // "Bars within 15 min by walk or bus, $–$$": bold values in a muted sentence
  const summary = (lead: string) => (
    <Text style={styles.summary}>
      <B>{lead}</B> within <B>{minutes} min</B> by <B>{modeWords}</B>{pin && <> of <B>the dropped pin</B></>}, <B>{priceWords(prices)}</B>
    </Text>
  );

  return (
    <View style={ui.root}>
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
        {pin && <Marker coordinate={pin} pinColor={colors.ink} />}
        {/* the open one's key changes so it remounts and redraws: pin views aren't tracked */}
        {list.map((p, i) => (
          <Marker key={`${p.id}-${i}-${p.id === openId}`} coordinate={p.location} onPress={() => open(p)} accessibilityLabel={`${i + 1}. ${p.name}`}
            tracksViewChanges={false}>
            <View style={[styles.pin, p.id === openId && styles.pinOpen]}><Text style={styles.pinText}>{i + 1}</Text></View>
          </Marker>
        ))}
      </MapView>

      {/* who's searching: just you (plus a dashed + to start a group), or the group's faces */}
      <Pressable onPress={() => router.push('/group')} style={styles.group} accessibilityRole="button"
        accessibilityLabel={others.length ? `Group: ${names(['you', ...others.map(m => m.name)])}. Tap to manage` : 'Just you. Start or join a group'}>
        <View style={styles.avatar}><Text style={[styles.avatarText, { color: colors.bg }]}>{initials(myName(session))}</Text></View>
        {others.length ? (
          <>
            {others.slice(0, 3).map((m, i) => (
              <View key={m.user_id} style={[styles.avatar, styles.overlap, { backgroundColor: colors.faces[i % 2] }]}>
                <Text style={styles.avatarText}>{initials(m.name)}</Text>
              </View>
            ))}
            <Text style={[ui.bold, { fontSize: 14, marginLeft: 4, flexShrink: 1 }]} numberOfLines={1}>{names(['You', ...others.map(m => m.name)])}</Text>
          </>
        ) : (
          <View style={styles.addFace}><Icon name="plus" size={16} color={colors.ink} /></View>
        )}
      </Pressable>

      <Pressable onPress={() => fit(shapes)} style={styles.recenter}
        accessibilityRole="button" accessibilityLabel={loading ? 'Updating travel area' : 'Recenter on travel area'}>
        {loading ? <ActivityIndicator size="small" color={colors.ink} /> : <Icon name="crosshairs-gps" size={22} color={colors.ink} />}
      </Pressable>

      <View style={styles.notes} pointerEvents="box-none">
        {picks.length > 0 && (
          <Pressable onPress={() => router.push('/vote')} style={styles.voting} accessibilityRole="button">
            <Text style={[ui.bold, { color: colors.bg }]}>Picking what's next</Text>
            <View style={styles.voteBtn}><Text style={styles.voteText}>Vote</Text></View>
          </Pressable>
        )}
        {error && !loading && (
          <Pressable onPress={() => setRetry(r => r + 1)} disabled={!origin} style={styles.banner} accessibilityRole={origin ? 'button' : undefined}>
            <Text style={styles.bannerText}>{error}</Text>
          </Pressable>
        )}
      </View>

      <BottomSheet
        ref={sheet}
        index={1}
        snapPoints={places ? RESULT_SNAPS : [PEEK]}
        enableDynamicSizing={!places}
        animatedIndex={sheetIdx}
        backgroundStyle={styles.sheet}
        handleIndicatorStyle={{ backgroundColor: colors.handle }}
        keyboardBehavior="interactive"
      >
        {openId ? (
          <BottomSheetScrollView style={contentStyle} contentContainerStyle={styles.listBody}>
            <Pressable onPress={() => setOpenId(null)} style={[styles.edit, { alignSelf: 'flex-start', flexDirection: 'row', gap: 2, paddingLeft: 8, marginBottom: 12 }]}
              accessibilityRole="button" accessibilityLabel="Back to results">
              <Icon name="chevron-left" size={20} color={colors.ink} />
              <Text style={styles.editText}>Results</Text>
            </Pressable>
            <PlaceView key={openId} id={openId} onRemoved={() => setOpenId(null)}
              onGoHere={at => { setOpenId(null); setPin(at); }} onSuggested={() => { loadGroup(); setOpenId(null); }} />
          </BottomSheetScrollView>
        ) : places ? (
          <BottomSheetFlatList
            data={list}
            windowSize={3} initialNumToRender={6} // each row's thumbnail is a billed photo call: mount only what's near the screen
            style={contentStyle}
            keyExtractor={(p: Place) => p.id}
            contentContainerStyle={styles.listBody}
            ListHeaderComponent={
              <View style={{ gap: 12, marginBottom: 6 }}>
                <View style={styles.headRow}>
                  {summary(`${places.length} ${places.length === 1 ? 'spot' : 'spots'}`)}
                  {/* results belong to these filters, so changing them starts from the search view */}
                  <Pressable onPress={() => { setPlaces(null); setEditing(true); sheet.current?.snapToIndex(1); }} style={styles.edit}
                    accessibilityRole="button" accessibilityLabel="Edit search">
                    <Text style={styles.editText}>Edit</Text>
                  </Pressable>
                </View>
                <View style={[styles.chips, { alignItems: 'center', flexWrap: 'wrap' }]}>
                  {SORTS.map(s => (
                    <Pressable key={s.id} onPress={() => setSort(s.id)} style={[styles.chip, sort === s.id && ui.on]}
                      accessibilityRole="button" accessibilityState={{ selected: sort === s.id }}>
                      <Text style={[styles.chipText, sort === s.id && { color: colors.bg }]}>{s.label}</Text>
                    </Pressable>
                  ))}
                  {others.length > 0 && <Text style={styles.left} accessibilityLiveRegion="polite">{picksLeft} of 3 picks left</Text>}
                </View>
              </View>
            }
            ListEmptyComponent={<Text style={ui.sub}>No open spots found. Try more time, another mode, or another category.</Text>}
            ListFooterComponent={places.length ? <Text style={[ui.google, { marginTop: 12 }]}>Google Maps</Text> : undefined}
            extraData={[picks, suggesting]}
            renderItem={({ item: p, index }: { item: Place; index: number }) => {
              if (!others.length) return <PlaceRow p={p} n={index + 1} onPress={() => open(p)} />;
              // up for the vote already: yours you can take back, a friend's just says so
              const pick = picks.find(s => s.place_id === p.id), up = !!pick, mine = pick?.by === myId;
              const full = !up && picksLeft <= 0, off = full || (up && !mine);
              return (
                <PlaceRow p={p} n={index + 1} onPress={() => open(p)} action={
                  <Pressable onPress={() => toVote(p, mine)} disabled={off || !!suggesting} style={[styles.suggest, up && ui.on, full && { borderColor: colors.line }]}
                    accessibilityRole="button" accessibilityLabel={`${up ? 'Suggested' : 'Suggest'} ${p.name}`}
                    accessibilityHint={mine ? 'Takes your suggestion back' : undefined} accessibilityState={{ disabled: off }}>
                    {suggesting === p.id ? <ActivityIndicator size="small" color={colors.ink} />
                      : <Text style={[styles.suggestText, up && { color: colors.bg }, full && { color: colors.muted }]}>{up ? 'Suggested' : 'Suggest'}</Text>}
                  </Pressable>
                } />
              );
            }}
          />
        ) : (
          <BottomSheetView>
            <Animated.View style={[styles.sheetBody, contentStyle]}>
              <View style={styles.headRow}>
                {summary(what)}
                <Pressable onPress={() => setEditing(!editing)} style={styles.edit}
                  accessibilityRole="button" accessibilityState={{ expanded: editing }}>
                  <Text style={styles.editText}>{editing ? 'Done' : 'Edit'}</Text>
                </Pressable>
              </View>
              {pin && me && (
                <Pressable onPress={() => setPin(null)} style={[styles.edit, { alignSelf: 'flex-start', flexDirection: 'row', gap: 6 }]} accessibilityRole="button">
                  <Icon name="crosshairs-gps" size={16} color={colors.ink} />
                  <Text style={styles.editText}>Use my location instead</Text>
                </Pressable>
              )}
              {/* picked categories sit in the field like tokens; tap one to take it out */}
              <View style={styles.searchBox}>
                <Icon name="magnify" size={20} color={colors.muted} />
                {categories.map(id => (
                  <Pressable key={id} onPress={() => setCategories(categories.filter(x => x !== id))} style={styles.token}
                    accessibilityRole="button" accessibilityLabel={`Remove ${label(id)}`}>
                    <Text style={styles.tokenText}>{label(id)}</Text>
                    <Icon name="close" size={14} color={colors.bg} />
                  </Pressable>
                ))}
                <BottomSheetTextInput
                  value={query} onChangeText={setQuery} onSubmitEditing={search} returnKeyType="search" maxLength={100}
                  placeholder={categories.length ? 'Add a vibe, dish or name' : 'What are you in the mood for?'}
                  placeholderTextColor={colors.muted} style={styles.input}
                />
              </View>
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
              {editing && <Filters modes={modes} onModes={setModes} minutes={minutes} onMinutes={setMinutes} prices={prices} onPrices={setPrices} />}
              {searchError && <Text style={ui.sub}>{searchError}</Text>}
              <Pressable onPress={search} disabled={!origin || searching} style={[ui.cta, !origin && { opacity: 0.5 }]}
                accessibilityRole="button" accessibilityLabel={searching ? 'Searching' : undefined}>
                {searching ? <ActivityIndicator color={colors.bg} /> : <Text style={ui.ctaText}>Show spots</Text>}
              </Pressable>
              {editing && <Text style={[ui.small, { textAlign: 'center' }]}>Long-press anywhere on the map to search from there.</Text>}
            </Animated.View>
          </BottomSheetView>
        )}
      </BottomSheet>
    </View>
  );
}

const B = ({ children }: { children: React.ReactNode }) => <Text style={{ color: colors.ink, fontWeight: '700' }}>{children}</Text>;

const styles = StyleSheet.create({
  group: {
    position: 'absolute', top: 60, left: 16, maxWidth: '75%', flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: 24, height: 48, paddingLeft: 6, paddingRight: 12, ...shadow,
  },
  avatar: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.white,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  overlap: { marginLeft: -10 },
  avatarText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  addFace: {
    width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.edge,
    marginLeft: 4, alignItems: 'center', justifyContent: 'center',
  },
  recenter: {
    position: 'absolute', top: 60, right: 16, width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow,
  },
  notes: { position: 'absolute', top: 120, left: 16, right: 16, gap: 8, alignItems: 'flex-start' },
  voting: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.accent, borderRadius: 22, paddingLeft: 16, paddingRight: 4, height: 44, ...shadow,
  },
  voteBtn: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.bg, justifyContent: 'center' },
  voteText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  banner: { alignSelf: 'center', backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, ...shadow },
  bannerText: { color: colors.ink, fontSize: 14, textAlign: 'center' },
  pin: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  pinOpen: { backgroundColor: colors.red, transform: [{ scale: 1.2 }] },
  pinText: { color: colors.bg, fontWeight: '700', fontSize: 13 },
  sheet: { backgroundColor: colors.bg, borderRadius: 28 },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  listBody: { paddingHorizontal: 16, paddingBottom: 24 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  summary: { flex: 1, fontSize: 20, lineHeight: 26, color: colors.muted },
  edit: { height: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
  editText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 8, paddingLeft: 14, paddingRight: 8,
    borderRadius: 16, backgroundColor: colors.field, flexWrap: 'wrap',
  },
  token: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingLeft: 12, paddingRight: 8, borderRadius: 10, backgroundColor: colors.accent },
  tokenText: { fontSize: 14, fontWeight: '600', color: colors.bg },
  input: { flex: 1, minWidth: 120, height: 36, fontSize: 15, color: colors.ink },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.field },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  left: { marginLeft: 'auto', fontSize: 12, fontWeight: '600', color: colors.muted },
  suggest: { height: 40, minWidth: 92, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  suggestText: { fontSize: 13, fontWeight: '700', color: colors.ink },
});
