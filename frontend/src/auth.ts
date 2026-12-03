import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Session, createClient } from '@supabase/supabase-js';
import type { Mode } from './api';

// the anon key is public by design; row-level security in Supabase decides what each user can touch
export const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { storage: AsyncStorage, detectSessionInUrl: false, flowType: 'pkce' }, // pkce: Google sends back a one-time code, not tokens
});

// refresh the token only while the app is in front (Supabase's React Native advice)
AppState.addEventListener('change', s => (s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));

// Google through Supabase: a browser sheet opens Google, Supabase redirects to crawl://auth with a code, the sheet
// catches that address itself (so it works in Expo Go too), and the code is swapped for a session.
// Not Linking.createURL: in Expo Go that's exp://<LAN IP>/…, and Supabase never redirects to a private IP.
// ponytail: Android Expo Go hands crawl:// to the OS instead of catching it; fine in a real build.
// crawl://** must be in Supabase's Redirect URLs. Closing the sheet just returns.
const redirectTo = 'crawl://auth';
export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (res.type !== 'success') return;
  const { code, error_description } = Linking.parse(res.url).queryParams ?? {};
  if (typeof code !== 'string') throw new Error(String(error_description ?? 'Google sign-in failed'));
  // flowId picks this attempt's PKCE verifier (supabase-js is retiring the shared fallback slot)
  const { error: e } = await supabase.auth.exchangeCodeForSession(code, { flowId: data.flowId ?? undefined });
  if (e) throw e;
}

// latest access token, for backend calls; kept in sync on sign-in, sign-out and refresh
export let token: string | undefined;
supabase.auth.onAuthStateChange((_e, s) => { token = s?.access_token; });

// undefined until the stored session has been read, so the sign-in screen doesn't flash on launch.
// ponytail: opened offline with an expired token, this reads null (sign-in screen) until the refresh succeeds
// online, then the tabs come back on their own; show an offline note there if that bites
export function useSession() {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s)); // fires once with the stored session
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

// what the database names you in a group (outing_groups migration): full name, else the email before the @
export const myName = (s: Session | null | undefined) => s?.user.user_metadata.full_name || s?.user.email?.split('@')[0] || '';
export const defaultModes = (s: Session | null | undefined): Mode[] => s?.user.user_metadata.modes ?? ['car'];
