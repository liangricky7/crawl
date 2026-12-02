import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Place, photo } from './api';
import { MODE_META } from './FilterBar';
import { fastest, metaPrefix, openLabel } from './format';
import { colors } from './theme';

// a place in Explore's results or a list; badge = Explore's numbered pin
export function PlaceRow({ p, badge, note, onPress, onLongPress }: {
  p: Place; badge?: React.ReactNode; note?: string; onPress: () => void; onLongPress?: () => void;
}) {
  const f = fastest(p);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={row.row} accessibilityRole="button">
      <View>
        {p.photos[0]
          ? <Image source={photo(p.photos[0].name, 200)} style={row.thumb} />
          : <View style={row.thumb} />}
        {badge}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={row.name} numberOfLines={1}>{p.name}</Text>
        <Text style={row.meta} numberOfLines={2}>{metaPrefix(p)}<Text style={row.metaBold}>{openLabel(p)}</Text></Text>
        {note && <Text style={row.meta}>{note}</Text>}
      </View>
      {f && (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={row.name}>{f[1]} min</Text>
          <Text style={row.meta}>{MODE_META[f[0]].label.toLowerCase()}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const row = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.hairline,
  },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.hairline },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 14, color: colors.muted },
  metaBold: { fontWeight: '600', color: colors.ink },
});
