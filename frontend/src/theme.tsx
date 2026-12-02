import { StyleSheet, Text, View } from 'react-native';

// Sampled from docs/design/Home-hi-fi
export const colors = {
  cream: '#FCF9F2',
  white: '#FFFEFF',
  green: '#366752',
  ink: '#111111',
  muted: '#908C80', // input borders, placeholder text
  hairline: '#E0DDDC', // chip / pill borders
  isoMask: 'rgba(54, 103, 82, 0.18)', // brand-green wash over everything you can't reach
};

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.15,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};

// styles shared across screens
export const ui = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream },
  sub: { fontSize: 15, color: colors.muted },
  h1: { fontSize: 34, fontWeight: '700', color: colors.ink },
  h2: { fontSize: 22, fontWeight: '700', color: colors.ink },
  title: { fontSize: 20, fontWeight: '700', color: colors.ink },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  section: { fontSize: 17, fontWeight: '600', color: colors.muted, marginTop: 8 },
  bold: { fontSize: 16, fontWeight: '600', color: colors.ink },
  small: { fontSize: 13, color: colors.muted },
  cta: { height: 56, borderRadius: 16, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: colors.cream, fontSize: 19, fontWeight: '700' },
  ghost: { // secondary button next to or under a cta
    height: 56, borderRadius: 16, borderWidth: 2, borderColor: colors.green, paddingHorizontal: 16,
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
  },
  ghostText: { color: colors.green, fontSize: 17, fontWeight: '700' },
  google: { fontSize: 12, color: colors.muted, textAlign: 'center' }, // Google attribution, required where Places data shows
  on: { backgroundColor: colors.green, borderColor: colors.green }, // selected pill / chip / checkbox
});

// "—— or ——" between two ways to do something
export const Or = ({ text }: { text: string }) => (
  <View style={or.row}><View style={or.line} /><Text style={ui.sub}>{text}</Text><View style={or.line} /></View>
);
const or = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.hairline },
});
