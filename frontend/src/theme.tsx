import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';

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
  swatches: ['#FFC845', '#8FCAE6', '#D9D2E9', '#CFE3D3'], // tell your lists apart, in turn
  redTint: '#FCE6E4', // behind a problem's icon
  area: 'rgba(217, 52, 43, 0.10)', // inside the reachable area: red, faint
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
  h1: { fontSize: 30, fontWeight: '700', color: colors.ink },
  h2: { fontSize: 22, fontWeight: '700', color: colors.ink },
  title: { fontSize: 20, fontWeight: '700', color: colors.ink },
  name: { fontSize: 17, fontWeight: '700', color: colors.ink },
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

// a bold value in a muted sentence: "Within <B>15 min</B> by <B>walk</B>"
export const B = ({ children }: { children: React.ReactNode }) => <Text style={{ color: colors.ink, fontWeight: '700' }}>{children}</Text>;

// "—— or ——" between two ways to do something
export const Or = ({ text }: { text: string }) => (
  <View style={or.row}><View style={or.line} /><Text style={ui.sub}>{text}</Text><View style={or.line} /></View>
);
const or = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
});

// something went wrong or came back empty: what happened and what to do next; the buttons go in children
export const Problem = ({ icon, title, body, children }: { icon: keyof typeof Icon.glyphMap; title: string; body: string; children?: React.ReactNode }) => (
  <View style={{ gap: 14 }}>
    <View style={problem.row} accessibilityRole="alert">
      <View style={problem.icon}><Icon name={icon} size={22} color={colors.red} /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={problem.title}>{title}</Text>
        <Text style={problem.body}>{body}</Text>
      </View>
    </View>
    {children}
  </View>
);
const problem = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.redTint, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
});
