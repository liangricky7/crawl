import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { useSession } from '../../../src/auth';
import { Outing, findCode, getOutings, joinOuting, startOuting } from '../../../src/outings';
import { colors, ui } from '../../../src/theme';

// The Group sheet from Explore (docs/design/Group-Invite, Group-Join): a card sized to its content over the dimmed
// map, tab bar still showing. Invite friends into your live outing (share sheet, QR, code), or join a friend's.
export default function GroupSheet() {
  const [tab, setTab] = useState<'invite' | 'join'>('invite');
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => router.back()} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.tabs}>
          {(['invite', 'join'] as const).map(t => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]} accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}>
              <Text style={[styles.tabText, tab !== t && { color: colors.muted }]}>{t === 'invite' ? 'Invite friends' : 'Join a group'}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'invite' ? <Invite /> : <Join />}
      </View>
    </KeyboardAvoidingView>
  );
}

// "—— or share a join code ——"
const Or = ({ text }: { text: string }) => (
  <View style={styles.or}><View style={styles.line} /><Text style={ui.sub}>{text}</Text><View style={styles.line} /></View>
);

function Invite() {
  const me = useSession()?.user.id;
  const [live, setLive] = useState<Outing | null>();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const loading = useRef(false);
  // a failed poll keeps what's showing; the error only replaces the first load
  const load = () => {
    if (loading.current) return;
    loading.current = true;
    getOutings().then(o => { setLive(o.find(x => !x.ended_at) ?? null); setError(null); }, () => setError("Couldn't load your outing. Try again."))
      .finally(() => { loading.current = false; });
  };
  // re-checks every few seconds while the sheet is open, so friends show up as they join.
  // ponytail: polling; switch to Supabase Realtime on outing_members if it grows past this sheet
  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []));

  if (error && live === undefined) return <Text style={ui.sub} onPress={load}>{error}</Text>;
  if (live === undefined) return <ActivityIndicator color={colors.green} />;
  if (!live) return (
    <>
      {error && <Text style={ui.sub}>{error}</Text>}
      <Text style={ui.sub}>Friends join your live outing. Start one to get a code.</Text>
      <Pressable onPress={() => startOuting().then(load, () => setError("Couldn't start an outing. Try again."))} style={ui.cta} accessibilityRole="button">
        <Text style={ui.ctaText}>Start an Outing</Text>
      </Pressable>
    </>
  );
  const copy = () => Clipboard.setStringAsync(live.join_code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  const empty = Math.max(0, 3 - live.members.length); // dashed seats, like the design
  return (
    <>
      <Pressable onPress={() => Share.share({ message: `Join my outing on Crawl with code ${live.join_code}` })}
        style={[ui.cta, styles.row]} accessibilityRole="button">
        <Icon name="export-variant" size={24} color={colors.cream} />
        <Text style={ui.ctaText}>Send invite link</Text>
      </Pressable>
      <Or text="Or share a join code" />
      <View style={[styles.row, { gap: 20, alignItems: 'flex-start' }]}>
        <QRCode value={live.join_code} size={128} backgroundColor={colors.cream} />
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={ui.bold}>Group Code</Text>
          <Pressable onPress={copy} style={styles.codeBox} accessibilityRole="button" accessibilityLabel={`Copy code ${live.join_code}`}>
            <Text style={styles.code}>{live.join_code}</Text>
            <Icon name={copied ? 'check' : 'content-copy'} size={22} color={colors.ink} />
          </Pressable>
          <Text style={styles.small}>This code expires after the outing ends.</Text>
        </View>
      </View>
      <View style={styles.row}>
        {live.members.map(m => (
          <View key={m.user_id} style={styles.avatar}><Text style={ui.bold}>{m.user_id === me ? 'ME' : m.name.slice(0, 2).toUpperCase()}</Text></View>
        ))}
        {Array.from({ length: empty }, (_, i) => <View key={i} style={[styles.avatar, styles.seat]} />)}
        <Text style={[ui.bold, { flex: 1, textAlign: 'right' }]}>
          {live.members.length < 2 ? 'Waiting for group to join…' : `${live.members.length} in`}
        </Text>
      </View>
    </>
  );
}

function Join() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [permission, ask] = useCameraPermissions();
  const scanned = useRef(false); // the camera reports the same code many times a second

  const join = async (text: string) => {
    if (busy) return;
    const c = findCode(text);
    if (!c) return setNote('Codes look like ABCD-1234.');
    setBusy(true);
    setNote(null);
    try {
      await joinOuting(c);
      router.back();
      router.navigate('/outings'); // the joined outing is now your live one
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't join. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const scan = async () => {
    if (!permission?.granted && !(await ask()).granted) return setNote('Allow camera access in Settings to scan a code.');
    scanned.current = false;
    setScanning(true);
  };
  const off = busy || !code.trim();

  return (
    <>
      <View style={{ gap: 8 }}>
        <TextInput value={code} onChangeText={setCode} placeholder="Enter a join code" placeholderTextColor={colors.muted}
          autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => join(code)} style={styles.input} />
        <Text style={styles.small}>Type your join code provided by a friend, like ABCD-1234</Text>
      </View>
      <Pressable onPress={() => join(code)} disabled={off} accessibilityRole="button" style={[ui.cta, off && styles.off]}>
        {busy ? <ActivityIndicator color={colors.cream} /> : <Text style={ui.ctaText}>Join Group</Text>}
      </Pressable>
      {note && <Text style={ui.sub}>{note}</Text>}
      <Or text="Or scan a QR code" />
      {scanning ? (
        <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (scanned.current) return;
            scanned.current = true;
            setScanning(false);
            join(data);
          }} />
      ) : (
        <Pressable onPress={scan} disabled={busy} style={[ui.cta, styles.row, busy && styles.off]} accessibilityRole="button">
          <Icon name="qrcode-scan" size={24} color={colors.cream} />
          <Text style={ui.ctaText}>Scan QR Code</Text>
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.3)' },
  sheet: {
    backgroundColor: colors.cream, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 24, paddingTop: 10, paddingBottom: 24, gap: 18,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.muted, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  tabs: { flexDirection: 'row', padding: 5, borderRadius: 18, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.hairline },
  tab: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.white },
  tabText: { fontSize: 17, fontWeight: '700', color: colors.ink },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.hairline },
  codeBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingHorizontal: 16,
    borderRadius: 16, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.white,
  },
  code: { fontSize: 24, fontWeight: '700', color: colors.ink, letterSpacing: 1 },
  small: { fontSize: 13, color: colors.muted },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  seat: { backgroundColor: 'transparent', borderWidth: 2, borderStyle: 'dashed', borderColor: colors.hairline },
  input: {
    height: 56, paddingHorizontal: 16, fontSize: 18, color: colors.ink,
    borderRadius: 16, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.white,
  },
  off: { backgroundColor: colors.muted },
  camera: { height: 240, borderRadius: 16, overflow: 'hidden' },
});
