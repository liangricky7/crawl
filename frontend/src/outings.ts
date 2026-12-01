import { supabase } from './auth';

// Straight to Supabase like lists.ts; row-level security limits each user to outings they're a member of.
// An outing is also its group: the owner (user_id) shares join_code, members see it and add stops (see the
// outing_groups migration). One live outing per person, owned or joined; stops are place IDs in the order added.
export type Member = { user_id: string; name: string };
export type Outing = {
  id: string; user_id: string; name: string; started_at: string; ended_at: string | null; join_code: string;
  stops: string[]; members: Member[];
};

// newest first, so the live one (if any) is at the top
export async function getOutings(): Promise<Outing[]> {
  const { data } = await supabase.from('outings')
    .select('id, user_id, name, started_at, ended_at, join_code, outing_stops(place_id), outing_members(user_id, name)')
    .order('started_at', { ascending: false }).order('added_at', { referencedTable: 'outing_stops' })
    .order('joined_at', { referencedTable: 'outing_members' }).throwOnError();
  return data.map(({ outing_stops, outing_members, ...o }) => ({ ...o, stops: outing_stops.map(s => s.place_id), members: outing_members }));
}

// a friend's code, typed or scanned; the error says why it failed
export async function joinOuting(code: string) {
  const { error } = await supabase.rpc('join_outing', { code });
  if (error?.code === 'P0002') throw new Error('No live outing with that code. Check it, or ask for a new one.');
  if (error?.code === '23505') throw new Error("You're already in an outing. End or leave it first.");
  if (error) throw error;
}
// row-level security only lets you delete your own row
export const leaveOuting = async (id: string) =>
  void (await supabase.from('outing_members').delete().eq('outing_id', id).throwOnError());
// codes look like K7QM-3XPA: finds one in a scanned QR or pasted invite, or typed without the dash
export const findCode = (text: string) => {
  const t = text.toUpperCase(), c = t.replace(/[^A-Z0-9]/g, '');
  return t.match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)?.[0] ?? (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : null);
};

// named after the day it starts, e.g. "Saturday outing"; rename it from the Outings tab
export async function startOuting(): Promise<string> {
  const name = `${new Date().toLocaleDateString(undefined, { weekday: 'long' })} outing`;
  const { data, error } = await supabase.from('outings').insert({ name }).select('id').single();
  if (!error) return data.id;
  if (error.code !== '23505') throw error; // 23505 = one is already live (double tap, other device, joined one): use that one
  return (await supabase.from('outings').select('id').is('ended_at', null).single().throwOnError()).data.id;
}

// "Go Here Next": adds the place to the live outing, starting one if there isn't.
// A place already in it moves to the end (went back there), so it's where the next search starts.
export async function goHereNext(placeId: string) {
  const live = (await supabase.from('outings').select('id').is('ended_at', null).maybeSingle().throwOnError()).data;
  const outing_id = live?.id ?? await startOuting();
  await supabase.from('outing_stops').upsert({ outing_id, place_id: placeId, added_at: new Date().toISOString() }).throwOnError();
}

export const stopsOf = async (outingId: string) =>
  (await supabase.from('outing_stops').select('place_id').eq('outing_id', outingId).order('added_at').throwOnError()).data.map(r => r.place_id);
export const endOuting = async (id: string) =>
  void (await supabase.from('outings').update({ ended_at: new Date().toISOString() }).eq('id', id).is('ended_at', null).throwOnError());
export const renameOuting = async (id: string, name: string) =>
  void (await supabase.from('outings').update({ name: name.trim() }).eq('id', id).throwOnError());
export const deleteOuting = async (id: string) => void (await supabase.from('outings').delete().eq('id', id).throwOnError());
export const removeStop = async (outingId: string, placeId: string) =>
  void (await supabase.from('outing_stops').delete().eq('outing_id', outingId).eq('place_id', placeId).throwOnError());

// where Explore's next search starts: set by Go Here Next / Find Next Spot, taken once by Explore when it's focused
let next: { latitude: number; longitude: number } | null = null;
export const setNextOrigin = (o: typeof next) => { next = o; };
export const takeNextOrigin = () => { const o = next; next = null; return o; };
supabase.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') next = null; }); // never hand one account's stop to the next
