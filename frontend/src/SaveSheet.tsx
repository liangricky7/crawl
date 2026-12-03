import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Check } from './FilterBar';
import { List, addPlace, createList, getLists, listsWith, removePlace } from './lists';
import { prompt } from './dialog';
import { Sheet } from './Sheet';
import { colors, ui } from './theme';

// The place page's Save button: a checkbox per list (Saved first), plus making a new list with it.
export function SaveSheet({ placeId, visible, onClose, onSaved }: {
  placeId: string; visible: boolean; onClose: () => void; onSaved?: (saved: boolean) => void;
}) {
  const [lists, setLists] = useState<List[] | null>(null);
  const [has, setHas] = useState(new Set<string>());
  const [error, setError] = useState<string | null>(null);

  // a load drops its answer if a tap (or a newer load) came after it started, or a save is still in flight
  // (it may have read before that save landed), so it can't undo a tap
  const run = useRef(0);
  const saving = useRef(new Set<string>()); // lists with a save in flight: one at a time each, so an add + remove can't commit out of order
  const load = () => {
    const n = ++run.current;
    return Promise.all([getLists(), listsWith(placeId)]).then(([l, h]) => {
      if (n !== run.current || saving.current.size) return;
      setLists(l); setHas(h); setError(null);
    }, () => setError("Couldn't load your lists. Try again."));
  };
  // also loads while hidden, so the page's bookmark shows whether the place is saved anywhere
  useEffect(() => { load(); }, [visible, placeId]);
  useEffect(() => { if (lists) onSaved?.(has.size > 0); }, [has, lists]);

  const set = (id: string, on: boolean) => setHas(s => {
    const next = new Set(s);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const toggle = async (id: string) => {
    if (saving.current.has(id)) return;
    saving.current.add(id);
    const on = has.has(id);
    run.current++;
    set(id, !on); // show it right away; put it back if Supabase says no
    try {
      await (on ? removePlace : addPlace)(id, placeId);
    } catch {
      set(id, on);
      setError("Couldn't save. Try again.");
    } finally {
      saving.current.delete(id);
    }
  };
  const newList = () => prompt('New list', 'Name it, and this place goes in it.', async name => {
    try {
      await addPlace(await createList(name), placeId);
      await load();
    } catch {
      setError("Couldn't make that list. Try again.");
    }
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Sheet onClose={onClose}>
        <View style={styles.head}>
          <Text style={ui.title}>Save to</Text>
          <Pressable onPress={onClose} hitSlop={8}><Text style={ui.bold}>Done</Text></Pressable>
        </View>
        {!lists && !error && <ActivityIndicator color={colors.accent} />}
        {lists && (
          <View>{/* rows sit flush; Sheet's gap is for sections */}
            {lists.map(l => (
              <Pressable key={l.id} onPress={() => toggle(l.id)} style={styles.row}
                accessibilityRole="checkbox" accessibilityState={{ checked: has.has(l.id) }}>
                <Icon name={l.saved ? 'bookmark' : 'format-list-bulleted'} size={22} color={colors.ink} />
                <Text style={[ui.bold, { flex: 1 }]}>{l.name}</Text>
                <Check on={has.has(l.id)} />
              </Pressable>
            ))}
            <Pressable onPress={newList} style={styles.row} accessibilityRole="button">
              <Icon name="plus" size={22} color={colors.ink} />
              <Text style={ui.bold}>New list</Text>
            </Pressable>
          </View>
        )}
        {error && <Text style={ui.sub}>{error}</Text>}
      </Sheet>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
