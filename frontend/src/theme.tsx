import { StyleSheet, Text, View } from 'react-native';

// Transit Lines (docs/DECISIONS.md): black and white like a station sign, color only where it means something
export const colors = {
  bg: '#FFFFFF', // screens and sheets
  white: '#FFFFFF', // buttons floating on the map
  field: '#F2F2F2', // inputs, unselected chips
  accent: '#1A1A1A', // main buttons and selected chips; text on it is bg
  ink: '#1A1A1A',
  muted: '#55575C', // secondary text, placeholders
  line: '#EAEAEA', // dividers, card outlines
  edge: '#8A909B', // outlines that mark a button, 3:1 on white
  handle: '#D0D0D0', // sheet grabbers
  red: '#D9342B', // the reachable area, the current stop, the leading vote
  faces: ['#FFC845', '#8FCAE6'], // friends' initials circles, alternating
  scrim: 'rgba(0, 0, 0, 0.3)', // dims the screen behind a sheet or card
  dimOnInk: '#BDBDBD', // secondary text on the dark live card
  fillOnInk: 'rgba(255, 255, 255, 0.12)', // round buttons on the dark live card
};

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.12,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};

// styles shared across screens
export const ui = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  sub: { fontSize: 15, color: colors.muted },
  h1: { fontSize: 34, fontWeight: '700', color: colors.ink },
  h2: { fontSize: 22, fontWeight: '700', color: colors.ink },
  title: { fontSize: 20, fontWeight: '700', color: colors.ink },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
  section: { fontSize: 17, fontWeight: '600', color: colors.muted, marginTop: 8 },
  bold: { fontSize: 16, fontWeight: '600', color: colors.ink },
  small: { fontSize: 13, color: colors.muted },
  cta: { height: 56, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: colors.bg, fontSize: 17, fontWeight: '700' },
  ghost: { // secondary button next to or under a cta
    height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: colors.edge, paddingHorizontal: 16,
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
  },
  ghostText: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  google: { fontSize: 12, color: colors.muted, textAlign: 'center' }, // Google attribution, required where Places data shows
  on: { backgroundColor: colors.accent, borderColor: colors.accent }, // selected pill / chip / checkbox
});

// "—— or ——" between two ways to do something
export const Or = ({ text }: { text: string }) => (
  <View style={or.row}><View style={or.line} /><Text style={ui.sub}>{text}</Text><View style={or.line} /></View>
);
const or = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
});
