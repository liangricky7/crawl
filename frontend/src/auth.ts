import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Session, createClient } from '@supabase/supabase-js';
import type { Mode } from './api';

// the anon key is public by design; row-level security in Supabase decides what each user can touch
export const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

// refresh the token only while the app is in front (Supabase's React Native advice)
AppState.addEventListener('change', s => (s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));

// No sign-in screen yet (real sign-in is v2): the app signs into one dev account from .env.
// ponytail: everyone running this build shares that account; swap for a real sign-in screen in v2
supabase.auth.getSession().then(async ({ data }) => {
  if (data.session) return;
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env.EXPO_PUBLIC_DEV_EMAIL ?? '', password: process.env.EXPO_PUBLIC_DEV_PASSWORD ?? '',
  });
  if (error) console.warn('Dev sign-in failed; check EXPO_PUBLIC_DEV_EMAIL / EXPO_PUBLIC_DEV_PASSWORD in .env:', error.message);
});

// latest access token, for backend calls; kept in sync on sign-in, sign-out and refresh
export let token: string | undefined;
supabase.auth.onAuthStateChange((_e, s) => { token = s?.access_token; });

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s)); // fires once with the stored session
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

export const defaultModes = (s: Session | null): Mode[] => s?.user.user_metadata.modes ?? ['car'];
