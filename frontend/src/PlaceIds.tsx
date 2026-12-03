import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { placeCache } from './api';
import { BackButton } from './BackButton';
import { places } from './format';
import { PlaceRow, row } from './PlaceRow';
import { colors, ui } from './theme';

// A list's or outing's places (route params: id, name). Rows show full info only for places already seen this
// session (searches or tapped open); the rest load on tap, one billed Details call each. v3: load every row
// once there's our own places API. `from` tells the place page what it was opened from, so it can remove a dead ID.
// note: a line under the place (who picked a stop); locked: no long-press to remove
type Item = { id: string; note?: string; locked?: boolean };
export function PlaceIds({ load, remove, place, from, empty }: {
  load: (id: string) => Promise<Item[]>;
  remove: (id: string, placeId: string) => Promise<void>;
  place: Href & string; from: 'list' | 'outing'; empty: string;
}) {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const [ids, setIds] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // on focus too, so a place opened from here shows in full on the way back
  useFocusEffect(useCallback(() => {
    load(id).then(x => { setIds(x); setError(null); }, () => setError("Couldn't load this. Try again."));
  }, [id]));

  const open = (placeId: string) => router.push({ pathname: place, params: { id: placeId, [from]: id } } as Href);
  const drop = (placeId: string) => Alert.alert('Remove this place?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(id, placeId).then(
      () => setIds(s => s?.filter(x => x.id !== placeId) ?? null), () => setError("Couldn't remove it. Try again.")) },
  ]);

  return (
    <View style={ui.root}>
      <FlatList
        data={ids ?? []}
        keyExtractor={x => x.id}
        windowSize={3} initialNumToRender={8} // thumbnails are billed photo calls
        contentContainerStyle={styles.body}
        ListHeaderComponent={
          <View style={{ gap: 4, marginBottom: 8 }}>
            <Text style={ui.h1}>{name}</Text>
            {ids && <Text style={ui.sub}>{places(ids.length)}</Text>}
            {error && <Text style={ui.sub}>{error}</Text>}
            {!ids && !error && <ActivityIndicator color={colors.accent} />}
          </View>
        }
        ListEmptyComponent={ids ? <Text style={ui.sub}>{empty}</Text> : undefined}
        ListFooterComponent={ids?.length ? <Text style={[ui.google, { marginTop: 12 }]}>Google Maps</Text> : undefined}
        renderItem={({ item: { id: item, note, locked } }) => {
          const p = placeCache.get(item);
          const onLongPress = locked ? undefined : () => drop(item);
          return p
            ? <PlaceRow p={p} note={note} onPress={() => open(item)} onLongPress={onLongPress} />
            : (
              <Pressable onPress={() => open(item)} onLongPress={onLongPress} style={row.row} accessibilityRole="button">
                <View style={[row.thumb, styles.center]}><Icon name="map-marker-outline" size={26} color={colors.muted} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>Saved place</Text>
                  <Text style={row.meta}>Tap to load</Text>
                  {note && <Text style={row.meta}>{note}</Text>}
                </View>
              </Pressable>
            );
        }}
      />
      <BackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, paddingTop: 120 }, // clear of the back button
  center: { alignItems: 'center', justifyContent: 'center' },
});
