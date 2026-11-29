import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Mode, photoUri, placeCache } from '../../../../src/api';
import { MODE_META } from '../../../../src/FilterBar';
import { fastest, metaPrefix, openLabel } from '../../../../src/format';
import { colors, shadow } from '../../../../src/theme';

// Apple Maps dirflg: d = drive, w = walk, r = transit (no bike flag; Maps picks)
const DIRFLG: Partial<Record<Mode, string>> = { car: 'd', walk: 'w', bus: 'r' };

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = placeCache.get(id);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const [hoursOpen, setHoursOpen] = useState(false);

  const back = (
    <Pressable onPress={() => router.back()} style={[styles.round, { top: insets.top + 8 }]}
      accessibilityRole="button" accessibilityLabel="Back">
      <Icon name="chevron-left" size={28} color={colors.ink} />
    </Pressable>
  );

  // the cache only holds the last search; a cold open (e.g. app reload) has nothing to show
  if (!p) return (
    <View style={[styles.root, styles.center]}>
      {back}
      <Text style={styles.sub}>This place isn't loaded anymore. Search again.</Text>
    </View>
  );

  const directions = () => {
    const f = fastest(p);
    const flg = f && DIRFLG[f[0]];
    const { latitude, longitude } = p.location;
    Linking.openURL(`https://maps.apple.com/?daddr=${latitude},${longitude}&q=${encodeURIComponent(p.name)}${flg ? `&dirflg=${flg}` : ''}`);
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ height: 300, backgroundColor: colors.hairline }}>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
            {p.photos.map(ph => (
              <View key={ph.name}>
                <Image source={{ uri: photoUri(ph.name, 800) }} style={{ width, height: 300 }} />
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
          <Text style={styles.sub}>{metaPrefix(p)}<Text style={styles.bold}>{openLabel(p.closesAt)}</Text></Text>

          <View style={styles.pills}>
            {(Object.entries(p.minutes) as [Mode, number][]).map(([m, min]) => (
              <View key={m} style={styles.pill}>
                <Icon name={MODE_META[m].icon} size={20} color={colors.ink} />
                <Text style={styles.bold}>{min} min {MODE_META[m].label.toLowerCase()}</Text>
              </View>
            ))}
          </View>

          <Pressable onPress={directions} style={styles.cta} accessibilityRole="button">
            <Icon name="navigation-variant-outline" size={22} color={colors.cream} />
            <Text style={styles.ctaText}>Directions</Text>
          </Pressable>

          <View style={styles.card}>
            <Pressable onPress={() => setHoursOpen(!hoursOpen)} style={styles.cardRow}
              accessibilityRole="button" accessibilityState={{ expanded: hoursOpen }}>
              <Icon name="clock-outline" size={24} color={colors.ink} />
              <Text style={[styles.bold, { flex: 1 }]}>Hours</Text>
              <Text style={styles.sub}>{openLabel(p.closesAt)}</Text>
              <Icon name={hoursOpen ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
            </Pressable>
            {hoursOpen && p.hours.map(h => <Text key={h} style={[styles.sub, { paddingLeft: 50 }]}>{h}</Text>)}
            {p.address && (
              <View style={[styles.cardRow, styles.divider]}>
                <Icon name="map-marker-outline" size={24} color={colors.ink} />
                <Text style={styles.bold}>Address</Text>
                <Text style={[styles.sub, { flex: 1, textAlign: 'right' }]}>{p.address}</Text>
              </View>
            )}
          </View>
          <Text style={styles.google}>Google Maps</Text>
        </View>
      </ScrollView>
      {back}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  round: {
    position: 'absolute', left: 16, width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', ...shadow,
  },
  credit: {
    position: 'absolute', left: 10, bottom: 10, fontSize: 11, color: colors.white,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3,
  },
  dots: { position: 'absolute', bottom: 14, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.7)' },
  dotOn: { backgroundColor: colors.ink },
  body: { padding: 20, gap: 14 },
  h1: { fontSize: 32, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 15, color: colors.muted },
  bold: { fontSize: 16, fontWeight: '600', color: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14,
    borderRadius: 20, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white,
  },
  cta: {
    flexDirection: 'row', gap: 8, height: 56, borderRadius: 16, backgroundColor: colors.green,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaText: { color: colors.cream, fontSize: 19, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white, paddingVertical: 4 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.hairline },
  google: { fontSize: 12, color: colors.muted, textAlign: 'center' },
});
