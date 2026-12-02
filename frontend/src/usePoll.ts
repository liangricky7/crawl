import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

// Runs load now and every 4 s while the screen is focused; returns it for refreshing after an action.
// A run asked for mid-load happens right after, so your own change never waits for the next poll.
// load handles its own errors. ponytail: polling; switch to Supabase Realtime if more screens need live data
export function usePoll(load: () => Promise<unknown>) {
  const latest = useRef(load);
  latest.current = load;
  const busy = useRef(false), again = useRef(false);
  const run = useCallback(async () => {
    if (busy.current) return void (again.current = true);
    busy.current = true;
    try { await latest.current(); } finally {
      busy.current = false;
      if (again.current) { again.current = false; run(); }
    }
  }, []);
  useFocusEffect(useCallback(() => { run(); const t = setInterval(run, 4000); return () => clearInterval(t); }, [run]));
  return run;
}
