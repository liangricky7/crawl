import { ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheet } from './Sheet';
import { colors, ui } from './theme';

// Crawl's own confirm / notice / name card, in place of iOS alerts: a card that rises from the bottom like the
// other sheets. DialogHost is mounted once in app/_layout.tsx, and again inside any <Modal> (it would sit under it
// otherwise); the newest mounted host shows the card.
type Action = { text: string; tone?: 'primary' | 'danger'; onPress?: (text: string) => void };
type Dialog = { title: string; message?: string; input?: string; actions: Action[]; cancel?: boolean };
const hosts: ((d: Dialog) => void)[] = [];
export const dialog = (d: Dialog) => hosts.at(-1)?.(d);

// "End the outing?" with one red (or black) button and Cancel
export const confirm = (title: string, message: string | undefined, text: string, onOk: () => void, tone: Action['tone'] = 'danger') =>
  dialog({ title, message, actions: [{ text, tone, onPress: onOk }] });
// something went wrong: just OK
export const notice = (title: string, message?: string) => dialog({ title, message, actions: [{ text: 'OK', tone: 'primary' }], cancel: false });
// asks for a name; onOk only gets a non-blank one
export const prompt = (title: string, message: string | undefined, onOk: (text: string) => void, value = '') =>
  dialog({ title, message, input: value, actions: [{ text: 'Save', tone: 'primary', onPress: t => { if (t.trim()) onOk(t); } }] });

export function DialogHost() {
  const [d, setD] = useState<Dialog>();
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const bottom = useSafeAreaInsets().bottom;
  useEffect(() => {
    const show = (x: Dialog) => { setText(x.input ?? ''); setD(x); };
    hosts.push(show);
    return () => { hosts.splice(hosts.indexOf(show), 1); };
  }, []);
  useEffect(() => { if (d?.input !== undefined) setTimeout(() => input.current?.focus(), 50); }, [d]);
  if (!d) return null;
  const close = () => setD(undefined);
  const tap = (a: Action) => { close(); a.onPress?.(text); };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.back}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[sheet.card, styles.card, { paddingBottom: 20 + bottom }]} accessibilityViewIsModal>
        <View style={[sheet.grabber, { marginBottom: 4 }]} />
        <View style={{ gap: 6 }}>
          <Text style={ui.h2} accessibilityRole="header">{d.title}</Text>
          {d.message && <Text style={ui.sub}>{d.message}</Text>}
        </View>
        {d.input !== undefined && (
          <TextInput ref={input} value={text} onChangeText={setText} selectTextOnFocus maxLength={60} accessibilityLabel={d.title}
            onSubmitEditing={() => tap(d.actions[0])} style={styles.input} />
        )}
        {d.actions.map(a => (
          <Pressable key={a.text} onPress={() => tap(a)} accessibilityRole="button"
            style={a.tone ? [ui.cta, a.tone === 'danger' && { backgroundColor: colors.red }] : ui.ghost}>
            <Text style={a.tone ? ui.ctaText : ui.ghostText}>{a.text}</Text>
          </Pressable>
        ))}
        {d.cancel !== false && (
          <Pressable onPress={close} style={styles.cancel} accessibilityRole="button">
            <Text style={ui.ghostText}>Cancel</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  back: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  card: { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
  input: { height: 52, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.field, fontSize: 17, color: colors.ink },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center' },
});
