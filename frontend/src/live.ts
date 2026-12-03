import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './auth';
import { Outing, Suggestion, getLiveVote } from './outings';

// Your live outing and its vote, shared by every screen and kept current by Supabase Realtime: a friend joining,
// leaving, suggesting, voting or adding a stop shows up everywhere right away, without each screen polling.
// outing: undefined until the first load, null when you have none. failed: the last load didn't answer.
type Live = { outing?: Outing | null; picks: Suggestion[]; failed: boolean };
const EMPTY: Live = { picks: [], failed: false };
let state = EMPTY;
const subs = new Set<() => void>();
let me: string | undefined;
let channel: RealtimeChannel | null = null, channelKey = '';

const set = (s: Live) => { state = s; listen(); subs.forEach(f => f()); };

let run = 0, timer: ReturnType<typeof setTimeout> | undefined, waiting: (() => void)[] = [];
// one action fires several changes (a suggestion and its vote): wait a beat and load once.
// Resolves once the screens show the result.
export function refreshLive() {
  clearTimeout(timer);
  return new Promise<void>(done => {
    waiting.push(done);
    timer = setTimeout(async () => {
      const n = ++run, these = waiting; // a slower, older load never overwrites a newer one
      waiting = [];
      try {
        const { outing, picks } = await getLiveVote();
        if (n === run) set({ outing, picks, failed: false });
      } catch {
        if (n === run) set({ ...state, failed: true });
      }
      these.forEach(f => f());
    }, 100);
  });
}

// while you're in an outing, its row: any change to its members, stops, suggestions or votes stamps it
// (20261202050000_outing_realtime_private). Joining, starting or being removed isn't heard: this phone refreshes
// after its own join or start, and on focus or coming back to the front.
let gen = 0;
function listen() {
  const key = me && state.outing ? state.outing.id : '';
  if (key === channelKey) return;
  if (channel) supabase.removeChannel(channel);
  channel = null;
  channelKey = key;
  if (!key) return;
  // a fresh topic each time: removeChannel finishes later, and reusing the name would hand back the dying channel
  channel = supabase.channel(`live:${key}:${++gen}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'outings', filter: `id=eq.${key}` }, () => refreshLive())
    // ended with no stops: the database deletes it (20261202060000), and members can't see that update any more
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'outings', filter: `id=eq.${key}` }, () => refreshLive())
    .subscribe(s => { if (s === 'SUBSCRIBED') refreshLive(); }); // catch up on anything missed while connecting
}

supabase.auth.onAuthStateChange((e, s) => {
  me = s?.user.id;
  if (e !== 'SIGNED_OUT') return listen();
  clearTimeout(timer); // a load still in flight or waiting is the last account's: drop it
  run++;
  waiting.splice(0).forEach(f => f());
  set(EMPTY);
});
// the socket may have dropped while in the background
AppState.addEventListener('change', s => { if (s === 'active' && me) refreshLive(); });

export function useLive() {
  const live = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
  useEffect(() => { if (state.outing === undefined) refreshLive(); }, []);
  return live;
}
