import { useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { signInWithGoogle, supabase } from './auth';
import { Captcha, captchaOn } from './Captcha';
import { B, Or, colors, ui } from './theme';

// Shown in place of the tabs until there's a session (see app/(tabs)/_layout.tsx). Google, or email + password.
export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false); // false = sign in, true = create account
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0); // bumped to remount the widget: each token works once

  // the tabs replace this screen on their own once a session exists
  const run = async (f: () => Promise<string | null | void>) => {
    if (busy) return; // Return on the keyboard skips the disabled button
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
  const google = () => run(signInWithGoogle);
  const empty = !email.trim() || !password || (captchaOn && !captchaToken);
  const submit = () => !empty && run(async () => { // Return on the keyboard skips the disabled button
    const creds = { email: email.trim(), password, options: { captchaToken: captchaToken || undefined } };
    setCaptchaToken('');
    setCaptchaKey(k => k + 1); // spent, win or lose
    const { data, error } = await (creating ? supabase.auth.signUp(creds) : supabase.auth.signInWithPassword(creds));
    if (error) throw error;
    // only sign-up comes back without a session: Supabase's "Confirm email" is on, so the account waits for that link
    return data.session ? null : 'Check your email to confirm your account, then sign in.';
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.back}>
      {/* a tap anywhere that isn't a field or button closes the keyboard */}
      <Pressable style={{ flex: 1 }} onPress={Keyboard.dismiss} accessible={false}>
      {/* the reachable area around you, the app's one idea */}
      <View style={styles.top} accessible={false}>
        <View style={styles.area} />
        <View style={styles.me} />
      </View>
      <View style={styles.sheet}>
        <View style={{ gap: 4 }}>
          <Text style={styles.logo} accessibilityRole="header">Crawl</Text>
          <Text style={styles.tag}>What can you reach from here?</Text>
        </View>

        <Pressable onPress={google} disabled={busy} style={[ui.ghost, { borderColor: colors.line }]} accessibilityRole="button">
          <Icon name="google" size={20} color={colors.ink} />
          <Text style={ui.ghostText}>Continue with Google</Text>
        </Pressable>

        <Or text="or with email" />

        <TextInput value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={colors.muted} accessibilityLabel="Email"
          autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" style={styles.input} />
        <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.muted} accessibilityLabel="Password"
          secureTextEntry textContentType={creating ? 'newPassword' : 'password'} onSubmitEditing={submit} style={styles.input} />
        <Captcha key={captchaKey} onToken={setCaptchaToken} />
        <Pressable onPress={submit} disabled={busy || empty} accessibilityRole="button" style={[ui.cta, empty && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={ui.ctaText}>{creating ? 'Create account' : 'Sign in'}</Text>}
        </Pressable>
        {note && <Text style={[ui.sub, { textAlign: 'center' }]} accessibilityLiveRegion="polite">{note}</Text>}

        <Pressable onPress={() => { setCreating(!creating); setNote(null); }} style={styles.swap} accessibilityRole="button">
          <Text style={ui.sub}>{creating ? 'Have an account? ' : 'New here? '}
            <B>{creating ? 'Sign in' : 'Create an account'}</B>
          </Text>
        </Pressable>
      </View>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: colors.field },
  top: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  area: {
    position: 'absolute', width: 200, height: 170, borderRadius: 90, transform: [{ rotate: '-12deg' }],
    borderWidth: 2, borderStyle: 'dashed', borderColor: colors.red, backgroundColor: colors.area,
  },
  me: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.white, backgroundColor: colors.red },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingTop: 28, paddingBottom: 34, gap: 14 },
  logo: { fontSize: 34, fontWeight: '800', color: colors.ink },
  tag: { fontSize: 20, fontWeight: '500', color: colors.muted },
  input: { height: 52, paddingHorizontal: 14, fontSize: 16, color: colors.ink, borderRadius: 14, backgroundColor: colors.field },
  swap: { height: 44, alignItems: 'center', justifyContent: 'center' },
});
