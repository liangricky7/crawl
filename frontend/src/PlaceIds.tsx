import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { placeCache } from './api';
import { BackButton } from './BackButton';
import { places, stops } from './format';
import { PlaceRow, row } from './PlaceRow';
import { confirm } from './dialog';
import { SaveSheet } from './SaveSheet';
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
  const [saving, setSaving] = useState<string | null>(null); // the stop whose Save sheet is open

  // on focus too, so a place opened from here shows in full on the way back
  useFocusEffect(useCallback(() => {
    load(id).then(x => { setIds(x); setError(null); }, () => setError("Couldn't load this. Try again."));
  }, [id]));

  const open = (placeId: string) => router.push({ pathname: place, params: { id: placeId, [from]: id } } as Href);
  const drop = (placeId: string) => confirm('Remove this place?', undefined, 'Remove', () => remove(id, placeId).then(
    () => setIds(s => s?.filter(x => x.id !== placeId) ?? null), () => setError("Couldn't remove it. Try again.")));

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
            {ids && <Text style={ui.sub}>{(from === 'outing' ? stops : places)(ids.length)}</Text>}
            {error && <Text style={ui.sub}>{error}</Text>}
            {!ids && !error && <ActivityIndicator color={colors.accent} />}
          </View>
        }
        ListEmptyComponent={ids ? <Text style={ui.sub}>{empty}</Text> : undefined}
        ListFooterComponent={ids?.length ? <Text style={[ui.google, { marginTop: 12 }]}>Google Maps</Text> : undefined}
        renderItem={({ item: { id: item, note, locked }, index }) => {
          const p = placeCache.get(item);
          const onLongPress = locked ? undefined : () => drop(item);
          const n = from === 'outing' ? index + 1 : undefined; // stops go in the order visited
          // a stop you liked goes in a list; a list's places are already saved
          const save = n !== undefined && (
            <Pressable onPress={() => setSaving(item)} style={styles.save} accessibilityRole="button"
              accessibilityLabel={`Save ${p?.name ?? `stop ${n}`} to a list`}>
              <Icon name="bookmark-outline" size={22} color={colors.ink} />
            </Pressable>
          );
          return p
            ? <PlaceRow p={p} n={n} note={note} onPress={() => open(item)} onLongPress={onLongPress} action={save} />
            : (
              <Pressable onPress={() => open(item)} onLongPress={onLongPress} style={row.row} accessibilityRole="button">
                {n !== undefined && <View style={row.num}><Text style={row.numText}>{n}</Text></View>}
                <View style={[row.thumb, styles.center]}><Icon name="map-marker-outline" size={26} color={colors.muted} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={ui.name}>{n ? `Stop ${n}` : 'Saved place'}</Text>
                  <Text style={row.meta}>Tap to load details</Text>
                  {note && <Text style={row.meta}>{note}</Text>}
                </View>
                {save}
              </Pressable>
            );
        }}
      />
      <BackButton />
      {saving && <SaveSheet placeId={saving} visible onClose={() => setSaving(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 24, paddingTop: 120 }, // clear of the back button
  center: { alignItems: 'center', justifyContent: 'center' },
  save: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
});
