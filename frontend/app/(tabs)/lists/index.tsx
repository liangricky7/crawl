import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { List, createList, deleteList, getLists, renameList } from '../../../src/lists';
import { places } from '../../../src/format';
import { prompt } from '../../../src/dialog';
import { renameOrDelete } from '../../../src/renameOrDelete';
import { Problem, colors, ui } from '../../../src/theme';

// No cover photos: lists hold place IDs only, and a photo would mean a billed Details call per list.
export default function ListsScreen() {
  const insets = useSafeAreaInsets();
  const [lists, setLists] = useState<List[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => getLists().then(l => { setLists(l); setError(null); }, () => setError("Couldn't load your lists."));
  useFocusEffect(useCallback(() => { load(); }, [])); // counts change while saving from other tabs
  const run = (f: () => Promise<unknown>) => f().then(load, () => setError("Couldn't save that. Try again."));

  const open = (l: List) => router.push({ pathname: '/lists/[id]', params: { id: l.id, name: l.name } });
  const newList = () => prompt('New list', undefined, name => run(() => createList(name)));
  const edit = (l: List) => renameOrDelete('list', l.name, name => run(() => renameList(l.id, name)), () => run(() => deleteList(l.id)),
    'Its places stay in your other lists.');

  const saved = lists?.find(l => l.saved);
  const mine = lists?.filter(l => !l.saved) ?? [];
  return (
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}>
      <View style={styles.head}>
        <Text style={ui.h1}>Lists</Text>
        <Pressable onPress={newList} style={styles.round} accessibilityRole="button" accessibilityLabel="New list">
          <Icon name="plus" size={22} color={colors.ink} />
        </Pressable>
      </View>
      {error && <Problem icon="alert-circle-outline" title={error} body="Check your connection and try again.">
        <Pressable onPress={load} style={ui.cta} accessibilityRole="button"><Text style={ui.ctaText}>Try again</Text></Pressable>
      </Problem>}
      {!lists && !error && <ActivityIndicator color={colors.accent} />}

      {saved && (
        <Pressable onPress={() => open(saved)} style={styles.saved} accessibilityRole="button">
          <Icon name="bookmark" size={22} color={colors.white} />
          <Text style={styles.savedTitle}>Saved</Text>
          <Text style={styles.savedSub}>{places(saved.count)}</Text>
        </Pressable>
      )}

      <View>
        {mine.map((l, i) => (
          <Pressable key={l.id} onPress={() => open(l)} onLongPress={() => edit(l)} style={styles.row}
            accessibilityRole="button" accessibilityHint="Long-press to rename or delete">
            <View style={[styles.swatch, { backgroundColor: colors.swatches[i % colors.swatches.length] }]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={ui.bold} numberOfLines={1}>{l.name}</Text>
              <Text style={ui.small}>{places(l.count)}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      {lists && (mine.length
        ? <Text style={ui.small}>Long-press a list to rename or delete it.</Text>
        : <Text style={ui.sub}>Make lists like Date night or Cheap eats with +, then save places to them from their page.</Text>)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 24, gap: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.ink },
  savedTitle: { flex: 1, fontSize: 20, fontWeight: '600', color: colors.white },
  savedSub: { fontSize: 13, color: colors.dimOnInk },
  row: { height: 68, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  swatch: { width: 44, height: 44, borderRadius: 12 },
});
