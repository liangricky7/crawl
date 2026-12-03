import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Place, photo } from './api';
import { MODE_META } from './FilterBar';
import { fastest, metaPrefix, openLabel } from './format';
import { colors, ui } from './theme';

// a place in Explore's results or a list. n = Explore's pin number; action = a button on the right (Suggest)
export function PlaceRow({ p, n, note, action, onPress, onLongPress }: {
  p: Place; n?: number; note?: string; action?: React.ReactNode; onPress: () => void; onLongPress?: () => void;
}) {
  const f = fastest(p);
  return (
    <View style={row.row}>
      {n !== undefined && <View style={row.num}><Text style={row.numText}>{n}</Text></View>}
      <Pressable onPress={onPress} onLongPress={onLongPress} style={row.tap} accessibilityRole="button"
        accessibilityLabel={n !== undefined ? `${n}. ${p.name}` : undefined}>
        {p.photos[0]
          ? <Image source={photo(p.photos[0].name, 200)} style={row.thumb} />
          : <View style={row.thumb} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.name} numberOfLines={1}>{p.name}</Text>
          <Text style={row.meta} numberOfLines={2}>{metaPrefix(p)}{openLabel(p)}</Text>
          {f && <Text style={row.metaBold}>{f[1]} min {MODE_META[f[0]].label.toLowerCase()}</Text>}
          {note && <Text style={row.meta}>{note}</Text>}
        </View>
      </Pressable>
      {action}
    </View>
  );
}

export const row = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  tap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.field },
  meta: { fontSize: 13, color: colors.muted },
  metaBold: { fontSize: 13, fontWeight: '600', color: colors.ink },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.bg, fontSize: 11, fontWeight: '700' },
});
