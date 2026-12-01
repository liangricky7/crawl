import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { signInWithGoogle, supabase } from './auth';
import { colors, ui } from './theme';

// Shown in place of the tabs until there's a session (see app/(tabs)/_layout.tsx). Google, or email + password.
export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false); // false = sign in, true = create account
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // the tabs replace this screen on their own once a session exists
  const run = async (f: () => Promise<string | null | void>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote((await f()) ?? null);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const google = () => run(async () => void (await signInWithGoogle()));
  const submit = () => run(async () => {
    if (!creating) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      return;
    }
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) throw error;
    // no session = Supabase's "Confirm email" is on, so the account waits for that link
    return data.session ? null : 'Check your email to confirm your account, then sign in.';
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={[ui.root, styles.body]}>
      <Text style={styles.logo}>Crawl</Text>
      <Text style={[ui.sub, { textAlign: 'center' }]}>What can you reach from here?</Text>

      <Pressable onPress={google} disabled={busy} style={[ui.ghost, styles.google]} accessibilityRole="button">
        <Icon name="google" size={22} color={colors.ink} />
        <Text style={[ui.ghostText, { color: colors.ink }]}>Continue with Google</Text>
      </Pressable>

      <View style={styles.or}>
        <View style={styles.line} /><Text style={ui.sub}>or</Text><View style={styles.line} />
      </View>

      <TextInput value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={colors.muted}
        autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" style={styles.input} />
      <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.muted}
        secureTextEntry textContentType={creating ? 'newPassword' : 'password'} onSubmitEditing={submit} style={styles.input} />
      <Pressable onPress={submit} disabled={busy || !email.trim() || !password} accessibilityRole="button"
        style={[ui.cta, (!email.trim() || !password) && { opacity: 0.5 }]}>
        {busy ? <ActivityIndicator color={colors.cream} /> : <Text style={ui.ctaText}>{creating ? 'Create Account' : 'Sign In'}</Text>}
      </Pressable>
      {note && <Text style={[ui.sub, { textAlign: 'center' }]}>{note}</Text>}

      <Pressable onPress={() => { setCreating(!creating); setNote(null); }} hitSlop={8} accessibilityRole="button">
        <Text style={[ui.bold, { textAlign: 'center' }]}>{creating ? 'Have an account? Sign in' : 'New here? Create an account'}</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  body: { justifyContent: 'center', paddingHorizontal: 24, gap: 14 },
  logo: { fontSize: 44, fontWeight: '800', color: colors.green, textAlign: 'center' },
  google: { borderColor: colors.hairline, backgroundColor: colors.white, marginTop: 20 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.hairline },
  input: {
    height: 52, paddingHorizontal: 14, fontSize: 17, color: colors.ink,
    borderRadius: 14, borderWidth: 1.5, borderColor: colors.muted, backgroundColor: colors.white,
  },
});
