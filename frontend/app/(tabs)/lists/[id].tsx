import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { placeCache } from '../../../src/api';
import { BackButton } from '../../../src/BackButton';
import { places } from '../../../src/format';
import { listPlaces, removePlace } from '../../../src/lists';
import { PlaceRow, row } from '../../../src/PlaceRow';
import { colors, ui } from '../../../src/theme';

// Newest first. Rows show full info only for places already seen this session (searches or tapped open);
// the rest load on tap, one billed Details call each. v3: load every row once there's our own places API.
export default function ListScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const [ids, setIds] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // on focus too, so a place opened from here shows in full on the way back
  useFocusEffect(useCallback(() => {
    listPlaces(id).then(setIds, () => setError("Couldn't load this list. Try again."));
  }, [id]));

  const open = (placeId: string) => router.push({ pathname: '/lists/place/[id]', params: { id: placeId, list: id } });
  const remove = (placeId: string) => Alert.alert('Remove from this list?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => removePlace(id, placeId).then(
      () => setIds(s => s?.filter(x => x !== placeId) ?? null), () => setError("Couldn't remove it. Try again.")) },
  ]);

  return (
    <View style={ui.root}>
      <FlatList
        data={ids ?? []}
        keyExtractor={x => x}
        contentContainerStyle={styles.body}
        ListHeaderComponent={
          <View style={{ gap: 4, marginBottom: 8 }}>
            <Text style={ui.h1}>{name}</Text>
            {ids && <Text style={ui.sub}>{places(ids.length)}</Text>}
            {error && <Text style={ui.sub}>{error}</Text>}
            {!ids && !error && <ActivityIndicator color={colors.green} />}
          </View>
        }
        ListEmptyComponent={ids ? <Text style={ui.sub}>Nothing here yet. Save places from their page in Explore.</Text> : undefined}
        ListFooterComponent={ids?.length ? <Text style={[ui.google, { marginTop: 12 }]}>Google Maps</Text> : undefined}
        renderItem={({ item }) => {
          const p = placeCache.get(item);
          return p
            ? <PlaceRow p={p} onPress={() => open(item)} onLongPress={() => remove(item)} />
            : (
              <Pressable onPress={() => open(item)} onLongPress={() => remove(item)} style={row.row} accessibilityRole="button">
                <View style={[row.thumb, styles.center]}><Icon name="bookmark-outline" size={26} color={colors.muted} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={row.name}>Saved place</Text>
                  <Text style={row.meta}>Tap to load</Text>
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
