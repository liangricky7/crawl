import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, ui } from './theme';

// Asks for a name. Alert.prompt is iOS-only (Android silently does nothing), so elsewhere PromptHost
// (mounted once in app/_layout.tsx) shows a small dialog instead. onOk only gets a non-blank name.
type Ask = { title: string; message?: string; value?: string; onOk: (text: string) => void };
let show: ((a: Ask) => void) | undefined;
export function prompt(title: string, message: string | undefined, onOk: (text: string) => void, value?: string) {
  const ok = (t?: string) => { if (t?.trim()) onOk(t); };
  if (Platform.OS === 'ios') Alert.prompt(title, message, ok, 'plain-text', value);
  else show?.({ title, message, value, onOk: ok });
}

export function PromptHost() {
  const [ask, setAsk] = useState<Ask>();
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { show = a => { setText(a.value ?? ''); setAsk(a); }; return () => { show = undefined; }; }, []);
  const close = () => setAsk(undefined);
  const ok = () => { close(); ask?.onOk(text); };
  return (
    <Modal visible={!!ask} transparent animationType="fade" onRequestClose={close} onShow={() => input.current?.focus()}>
      <View style={styles.back}>
        <View style={styles.box}>
          <Text style={ui.title}>{ask?.title}</Text>
          {ask?.message && <Text style={ui.sub}>{ask.message}</Text>}
          {/* focused on show: autoFocus fires before an Android dialog is attached */}
          <TextInput ref={input} value={text} onChangeText={setText} selectTextOnFocus onSubmitEditing={ok} style={styles.input} />
          <View style={styles.row}>
            <Pressable onPress={close} hitSlop={8} accessibilityRole="button"><Text style={ui.bold}>Cancel</Text></Pressable>
            <Pressable onPress={ok} hitSlop={8} accessibilityRole="button"><Text style={[ui.bold, { color: colors.green }]}>OK</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, justifyContent: 'center', padding: 32, backgroundColor: 'rgba(0, 0, 0, 0.3)' },
  box: { backgroundColor: colors.cream, borderRadius: 20, padding: 20, gap: 12 },
  input: {
    height: 52, paddingHorizontal: 14, fontSize: 17, color: colors.ink,
    borderRadius: 14, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.white,
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 28, paddingTop: 4 },
});
