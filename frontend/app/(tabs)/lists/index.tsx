import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { List, createList, deleteList, getLists, renameList } from '../../../src/lists';
import { places } from '../../../src/format';
import { colors, ui } from '../../../src/theme';

// No cover photos: lists hold place IDs only, and a photo would mean a billed Details call per list.
export default function ListsScreen() {
  const insets = useSafeAreaInsets();
  const [lists, setLists] = useState<List[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => getLists().then(l => { setLists(l); setError(null); }, () => setError("Couldn't load your lists. Reopen the tab to try again."));
  useFocusEffect(useCallback(() => { load(); }, [])); // counts change while saving from other tabs
  const run = (f: () => Promise<unknown>) => f().then(load, () => setError("Couldn't save that. Try again."));

  const open = (l: List) => router.push({ pathname: '/lists/[id]', params: { id: l.id, name: l.name } });
  const newList = () => Alert.prompt('New list', undefined, name => name?.trim() && run(() => createList(name)));
  const edit = (l: List) => Alert.alert(l.name, undefined, [
    { text: 'Rename', onPress: () => Alert.prompt('Rename list', undefined, name => name?.trim() && run(() => renameList(l.id, name)), 'plain-text', l.name) },
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert(`Delete "${l.name}"?`, 'Its places stay in your other lists.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run(() => deleteList(l.id)) },
    ]) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const saved = lists?.find(l => l.saved);
  return (
    <ScrollView style={ui.root} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24 }]}>
      <View style={styles.head}>
        <Text style={ui.h1}>My Lists</Text>
        <Pressable onPress={newList} style={styles.round} accessibilityRole="button" accessibilityLabel="New list">
          <Icon name="plus" size={26} color={colors.ink} />
        </Pressable>
      </View>
      {error && <Text style={ui.sub}>{error}</Text>}
      {!lists && !error && <ActivityIndicator color={colors.green} />}

      {saved && (
        <Pressable onPress={() => open(saved)} style={styles.savedCard} accessibilityRole="button">
          <Icon name="bookmark" size={32} color={colors.green} />
          <View style={{ flex: 1 }}>
            <Text style={styles.h2}>Saved</Text>
            <Text style={ui.sub}>{places(saved.count)}</Text>
          </View>
          <Icon name="chevron-right" size={26} color={colors.muted} />
        </Pressable>
      )}

      {lists && <Text style={styles.section}>Your Lists</Text>}
      <View style={styles.grid}>
        {lists?.filter(l => !l.saved).map(l => (
          <Pressable key={l.id} onPress={() => open(l)} onLongPress={() => edit(l)} style={styles.card}
            accessibilityRole="button" accessibilityHint="Long-press to rename or delete">
            <Icon name="format-list-bulleted" size={28} color={colors.green} />
            <Text style={styles.name} numberOfLines={2}>{l.name}</Text>
            <Text style={ui.sub}>{places(l.count)}</Text>
          </Pressable>
        ))}
        {lists && (
          <Pressable onPress={newList} style={[styles.card, styles.newCard]} accessibilityRole="button">
            <Icon name="plus" size={26} color={colors.ink} />
            <Text style={styles.name}>New List</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, gap: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h2: { fontSize: 22, fontWeight: '700', color: colors.ink },
  section: { fontSize: 17, fontWeight: '600', color: colors.muted, marginTop: 8 },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  savedCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18,
    borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    flexBasis: '47%', flexGrow: 1, minHeight: 120, padding: 16, gap: 6,
    borderRadius: 16, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.white,
  },
  newCard: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', borderColor: colors.muted, backgroundColor: 'transparent' },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
});
