import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import type { Mode } from './api';
import { colors, ui } from './theme';

// color = the mode's line color when it's switched on (Transit Lines)
export const MODE_META: Record<Mode, { label: string; icon: keyof typeof Icon.glyphMap; color: string }> = {
  walk: { label: 'Walk', icon: 'walk', color: colors.red },
  bike: { label: 'Bike', icon: 'bike', color: '#7A3E9D' },
  bus: { label: 'Bus', icon: 'bus', color: '#0062B1' },
  car: { label: 'Car', icon: 'car', color: colors.ink },
};
const MODES = Object.keys(MODE_META) as Mode[];
const MINUTES = [5, 10, 15, 20, 25, 30];

// "$–$$", "$ or $$$", "any price"
export const priceWords = (prices: number[]) => {
  const d = prices.map(l => '$'.repeat(l));
  return !d.length || d.length === 3 ? 'any price' : d.length === 1 ? d[0] : `${d[0]}${prices[1] - prices[0] > 1 ? ' or ' : '–'}${d[1]}`;
};

// Explore's Edit section: mode circles (each its line color when on), price and time segments
export function Filters({ modes, onModes, minutes, onMinutes, prices, onPrices }: {
  modes: Mode[]; onModes: (m: Mode[]) => void; minutes: number; onMinutes: (n: number) => void;
  prices: number[]; onPrices: (p: number[]) => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        {MODES.map(m => {
          const on = modes.includes(m);
          return (
            <Pressable key={m} onPress={() => toggleMode(modes, m, onModes)} style={[styles.circle, on && { backgroundColor: MODE_META[m].color }]}
              accessibilityRole="checkbox" accessibilityLabel={MODE_META[m].label} accessibilityState={{ checked: on }}>
              <Icon name={MODE_META[m].icon} size={22} color={on ? colors.bg : colors.ink} />
            </Pressable>
          );
        })}
        <View style={[styles.segments, { marginLeft: 'auto' }]}>
          {[1, 2, 3].map(l => {
            const on = prices.includes(l);
            return (
              <Pressable key={l} onPress={() => onPrices(on ? prices.filter(x => x !== l) : [...prices, l].sort())} style={[styles.segment, on && ui.on]}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Price: ${['cheap', 'middle', 'expensive'][l - 1]}`}>
                <Text style={[styles.segText, on && { color: colors.bg }]}>{'$'.repeat(l)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {/* ponytail: presets instead of the design's slider, no slider dependency; add one if people want 7 min */}
      <View style={styles.segments} accessibilityLabel="How far, in minutes">
        {MINUTES.map(n => (
          <Pressable key={n} onPress={() => onMinutes(n)} style={[styles.segment, { flex: 1 }, n === minutes && ui.on]}
            accessibilityRole="radio" accessibilityState={{ selected: n === minutes }} accessibilityLabel={`${n} minutes`}>
            <Text style={[styles.segText, n === minutes && { color: colors.bg }]}>{n === 30 ? '30 min' : n}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// at least one mode stays selected
const toggleMode = (modes: Mode[], m: Mode, onModes: (m: Mode[]) => void) => {
  const next = modes.includes(m) ? modes.filter(x => x !== m) : [...modes, m];
  if (next.length) onModes(next);
};

// also the Account tab's default-modes setting
export function ModePicker({ modes, onModes }: { modes: Mode[]; onModes: (m: Mode[]) => void }) {
  return (
    <View style={styles.grid}>
      {MODES.map(m => {
        const on = modes.includes(m);
        return (
          <Pressable key={m} onPress={() => toggleMode(modes, m, onModes)} style={[styles.modeBtn, on && styles.modeBtnOn]}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <Icon name={MODE_META[m].icon} size={24} color={colors.ink} />
            <Text style={[ui.bold, { flex: 1 }]}>{MODE_META[m].label}</Text>
            <Check on={on} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function Check({ on }: { on: boolean }) {
  return <View style={[styles.check, on && ui.on]}>{on && <Icon name="check" size={16} color={colors.bg} />}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 }, // fits a 360dp phone
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field },
  segments: { flexDirection: 'row', height: 44, borderRadius: 22, padding: 2, gap: 2, backgroundColor: colors.field },
  segment: { minWidth: 44, paddingHorizontal: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  segText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  modeBtn: {
    flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14,
    borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg,
  },
  modeBtnOn: { borderColor: colors.accent, borderWidth: 2 },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
});
