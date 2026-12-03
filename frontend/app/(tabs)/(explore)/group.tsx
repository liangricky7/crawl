import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { myName, useSession } from '../../../src/auth';
import { Outing, endOuting, findCode, initials, joinOuting, leaveOuting, removeMember, startOuting } from '../../../src/outings';
import { refreshLive, useLive } from '../../../src/live';
import { confirm, notice } from '../../../src/dialog';
import { Close, Sheet } from '../../../src/Sheet';
import { Or, colors, ui } from '../../../src/theme';

// The Group sheet from Explore: your live outing (who's in, invite, end or leave), or just you (start one, or join
// a friend's with a code or QR).
export default function GroupSheet() {
  const { outing: live, failed } = useLive(); // friends show up as they join

  return (
    <Sheet>
      {live === undefined
        ? failed ? <Text style={ui.sub} onPress={() => refreshLive()}>Couldn't load your outing. Tap to try again.</Text> : <ActivityIndicator color={colors.accent} />
        : live ? <Live live={live} /> : <Solo />}
    </Sheet>
  );
}

function Live({ live }: { live: Outing }) {
  const session = useSession(), me = session?.user.id;
  const owner = live.user_id === me;
  const [picked, setPicked] = useState<string | null>(null); // the friend the owner tapped to remove
  const [copied, setCopied] = useState(false);
  const pickedName = live.members.find(m => m.user_id === picked)?.name;
  const copy = () => Clipboard.setStringAsync(live.join_code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  const others = live.members.filter(m => m.user_id !== me);

  // owner ends it for everyone; a member just leaves
  const done = () => confirm(owner ? 'End the outing?' : 'Leave the outing?',
    !live.stops.length ? "It has no stops yet, so it won't be saved." // the database drops it (20261202060000)
      : owner ? 'It moves to History for everyone, and the code stops working.' : "It stays in your History, and you'll stop seeing its votes.",
    owner ? 'End outing' : 'Leave outing', () => (owner ? endOuting : leaveOuting)(live.id)
      .then(() => { refreshLive(); router.back(); }, () => notice(`Couldn't ${owner ? 'end' : 'leave'} it`, 'Try again.')));

  return (
    <>
      <View style={styles.head}>
        <Text style={[ui.h2, { flex: 1 }]} numberOfLines={1}>{live.name}</Text>
        <Close />
      </View>

      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Who's in · {live.members.length}</Text>
        <View style={[styles.row, { gap: 14 }]}>
          {[...live.members.filter(m => m.user_id === me), ...others].map(m => {
            const mine = m.user_id === me, i = others.indexOf(m);
            return (
              <Pressable key={m.user_id} onPress={() => setPicked(m.user_id)} disabled={!owner || mine} style={styles.member}
                accessibilityRole={owner && !mine ? 'button' : undefined} accessibilityLabel={mine ? 'You' : owner ? `Remove ${m.name}` : m.name}>
                <View style={[styles.face, { backgroundColor: mine ? colors.ink : colors.faces[i % 2] }, m.user_id === picked && styles.picked]}>
                  <Text style={[styles.faceText, mine && { color: colors.white }]}>{initials(mine ? myName(session) : m.name)}</Text>
                </View>
                <Text style={styles.memberName} numberOfLines={1}>{mine ? 'You' : m.name}</Text>
              </Pressable>
            );
          })}
        </View>
        {pickedName && (
          <View style={styles.confirm}>
            <Text style={[styles.confirmText, { flex: 1 }]}>Remove <Text style={{ fontWeight: '700' }}>{pickedName}</Text> from the outing?</Text>
            <Pressable onPress={() => setPicked(null)} style={styles.small} accessibilityRole="button">
              <Text style={[styles.confirmText, { color: colors.muted, fontWeight: '600' }]}>Keep</Text>
            </Pressable>
            {/* they leave, and the code changes so they can't rejoin with it */}
            <Pressable onPress={() => removeMember(live.id, picked!).then(() => { setPicked(null); refreshLive(); }, () => notice("Couldn't remove them", 'Try again.'))}
              style={[styles.small, { backgroundColor: colors.ink }]} accessibilityRole="button">
              <Text style={[styles.confirmText, { color: colors.white, fontWeight: '700' }]}>Remove</Text>
            </Pressable>
          </View>
        )}
        {(others.length === 0 || owner) && (
          <Text style={ui.small}>{others.length ? 'You started this outing. Tap a friend to remove them.' : 'Just you so far. Share the code to bring friends in.'}</Text>
        )}
      </View>

      <View style={styles.invite}>
        <View style={styles.qr}><QRCode value={live.join_code} size={96} backgroundColor={colors.white} /></View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>Group code</Text>
          <Pressable onPress={copy} style={styles.row} accessibilityRole="button" accessibilityLabel={`Copy code ${live.join_code}`}>
            <Text style={styles.code}>{live.join_code}</Text>
            <Icon name={copied ? 'check' : 'content-copy'} size={20} color={colors.ink} />
          </Pressable>
          <Text style={ui.small}>This code expires after the outing ends.</Text>
        </View>
      </View>

      <Pressable onPress={() => Share.share({ message: `Join my outing on Crawl with code ${live.join_code}` })}
        style={[ui.cta, styles.row, { justifyContent: 'center' }]} accessibilityRole="button">
        <Icon name="export-variant" size={22} color={colors.bg} />
        <Text style={ui.ctaText}>Send invite link</Text>
      </Pressable>
      <Pressable onPress={done} style={ui.ghost} accessibilityRole="button">
        <Text style={ui.ghostText}>{owner ? 'End outing' : 'Leave outing'}</Text>
      </Pressable>
    </>
  );
}

function Solo() {
  const session = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [permission, ask] = useCameraPermissions();
  const scanned = useRef(false); // the camera reports the same code many times a second

  const start = () => {
    setBusy(true);
    startOuting().then(() => refreshLive(), () => setNote("Couldn't start an outing. Try again.")).finally(() => setBusy(false));
  };
  const join = async (text: string) => {
    if (busy) return;
    const c = findCode(text);
    if (!c) return setNote('Codes look like ABCD-1234.');
    setBusy(true);
    setNote(null);
    try {
      await joinOuting(c);
      refreshLive();
      router.back(); // Explore shows the outing card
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
      <View style={styles.head}>
        <View style={[styles.face, { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ink }]}>
          <Text style={[styles.faceText, { color: colors.white, fontSize: 14 }]}>{initials(myName(session))}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={ui.h2}>Just you for now</Text>
          <Text style={ui.sub}>Start an outing to bring friends in.</Text>
        </View>
        <Close />
      </View>

      <Pressable onPress={start} disabled={busy} style={ui.cta} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={ui.ctaText}>Start an outing</Text>}
      </Pressable>
      <Or text="or join a friend's" />

      <View style={{ gap: 6 }}>
        <Text style={[ui.bold, { fontSize: 13 }]}>Group code</Text>
        <View style={styles.row}>
          <TextInput value={code} onChangeText={setCode} placeholder="ABCD-1234" placeholderTextColor={colors.muted} accessibilityLabel="Group code"
            autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => join(code)} style={styles.input} />
          <Pressable onPress={() => join(code)} disabled={off} style={[styles.join, off && { backgroundColor: colors.muted }]} accessibilityRole="button">
            <Text style={[ui.ctaText, { fontSize: 15 }]}>Join</Text>
          </Pressable>
        </View>
      </View>
      {note && <Text style={ui.sub}>{note}</Text>}

      {scanning ? (
        <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (scanned.current) return;
            scanned.current = true;
            setScanning(false);
            // a QR could come from anyone, so say which outing before joining it
            const c = findCode(data);
            if (!c) return setNote("That QR code isn't a Crawl join code.");
            confirm(`Join outing ${c}?`, "You'll see its stops and vote with its group.", 'Join', () => join(c), 'primary');
          }} />
      ) : (
        <Pressable onPress={scan} disabled={busy} style={ui.ghost} accessibilityRole="button">
          <Icon name="qrcode-scan" size={20} color={colors.ink} />
          <Text style={ui.ghostText}>Scan a QR code</Text>
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.muted },
  member: { width: 60, alignItems: 'center', gap: 4 },
  face: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  picked: { borderWidth: 3, borderColor: colors.ink },
  memberName: { fontSize: 12, fontWeight: '600', color: colors.ink },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, paddingLeft: 12, borderRadius: 14, backgroundColor: colors.field },
  confirmText: { fontSize: 14, color: colors.ink },
  small: { height: 40, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center' },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: 20, backgroundColor: colors.field },
  qr: { padding: 8, borderRadius: 12, backgroundColor: colors.white },
  code: { fontSize: 24, fontWeight: '700', color: colors.ink, letterSpacing: 1.5 },
  input: { flex: 1, height: 52, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.field, fontSize: 18, fontWeight: '600', letterSpacing: 1.5, color: colors.ink },
  join: { width: 88, height: 52, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  camera: { height: 240, borderRadius: 16, overflow: 'hidden' },
});
