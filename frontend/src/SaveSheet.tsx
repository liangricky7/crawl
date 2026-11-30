import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Check } from './FilterBar';
import { List, addPlace, createList, getLists, listsWith, removePlace } from './lists';
import { colors, ui } from './theme';

// The place page's Save button: a checkbox per list (Saved first), plus making a new list with it.
export function SaveSheet({ placeId, visible, onClose, onSaved }: {
  placeId: string; visible: boolean; onClose: () => void; onSaved: (saved: boolean) => void;
}) {
  const [lists, setLists] = useState<List[] | null>(null);
  const [has, setHas] = useState(new Set<string>());
  const [error, setError] = useState<string | null>(null);

  // a load drops its answer if a tap (or a newer load) came after it started, so it can't undo that tap
  const run = useRef(0);
  const load = () => {
    const n = ++run.current;
    return Promise.all([getLists(), listsWith(placeId)]).then(([l, h]) => {
      if (n !== run.current) return;
      setLists(l); setHas(h); setError(null);
    }, () => setError("Couldn't load your lists. Try again."));
  };
  // also loads while hidden, so the page's bookmark shows whether the place is saved anywhere
  useEffect(() => { load(); }, [visible, placeId]);
  useEffect(() => { if (lists) onSaved(has.size > 0); }, [has, lists]);

  const flip = (id: string) => setHas(s => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const toggle = async (id: string) => {
    const on = has.has(id);
    run.current++;
    flip(id); // show it right away; undo if Supabase says no
    try {
      await (on ? removePlace : addPlace)(id, placeId);
    } catch {
      flip(id);
      setError("Couldn't save. Try again.");
    }
  };
  const newList = () => Alert.prompt('New list', 'Name it, and this place goes in it.', async name => {
    if (!name?.trim()) return;
    try {
      await addPlace(await createList(name), placeId);
      await load();
    } catch {
      setError("Couldn't make that list. Try again.");
    }
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text style={styles.title}>Save to</Text>
          <Pressable onPress={onClose} hitSlop={8}><Text style={ui.bold}>Done</Text></Pressable>
        </View>
        {!lists && !error && <ActivityIndicator color={colors.green} />}
        {lists?.map(l => (
          <Pressable key={l.id} onPress={() => toggle(l.id)} style={styles.row}
            accessibilityRole="checkbox" accessibilityState={{ checked: has.has(l.id) }}>
            <Icon name={l.saved ? 'bookmark' : 'format-list-bulleted'} size={22} color={colors.ink} />
            <Text style={[ui.bold, { flex: 1 }]}>{l.name}</Text>
            <Check on={has.has(l.id)} />
          </Pressable>
        ))}
        {lists && (
          <Pressable onPress={newList} style={styles.row} accessibilityRole="button">
            <Icon name="plus" size={22} color={colors.ink} />
            <Text style={ui.bold}>New list</Text>
          </Pressable>
        )}
        {error && <Text style={ui.sub}>{error}</Text>}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { backgroundColor: colors.cream, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 40, gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  title: { fontSize: 20, fontWeight: '700', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
