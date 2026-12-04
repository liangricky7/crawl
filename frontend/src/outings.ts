import { supabase } from './auth';

// Straight to Supabase like lists.ts; row-level security limits each user to outings they're a member of.
// An outing is also its group: the owner (user_id) shares join_code, members see it and add stops (see the
// outing_groups migration). One live outing per person, owned or joined; stops are place IDs in the order added.
export type Member = { user_id: string; name: string };
// "Sam Lee" or sam.lee → SL, "Kim" → KI (not ME for you: it reads as M.E.)
export const initials = (name: string) => {
  const w = name.split(/[\s._-]+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase();
};
// "you", a member's name, or undefined for someone who left
export const nameOf = (members: Member[], uid: string, me?: string) => (uid === me ? 'you' : members.find(m => m.user_id === uid)?.name);
// members: who's in it now; everyone: also who left early (left_at), for History
export type Outing = {
  id: string; user_id: string; name: string; started_at: string; ended_at: string | null; join_code: string;
  tie_pick: string | null; tie_flipped_at: string | null; // the owner's coin flip or wheel: its pick, and when (20261202080000)
  stops: string[]; members: Member[]; everyone: (Member & { left_at: string | null })[];
};

const cols = 'id, user_id, name, started_at, ended_at, join_code, tie_pick, tie_flipped_at, outing_stops(place_id), outing_members(user_id, name, left_at)';
type Row = Omit<Outing, 'stops' | 'members' | 'everyone'> & { outing_stops: { place_id: string }[]; outing_members: Outing['everyone'] };
const toOuting = ({ outing_stops, outing_members, ...o }: Row): Outing =>
  ({ ...o, stops: outing_stops.map(s => s.place_id), members: outing_members.filter(m => !m.left_at), everyone: outing_members });
const myId = async () => (await supabase.auth.getSession()).data.session?.user.id;
// you're still in it: one you left early stays in History but isn't your live outing
export const isIn = (o: Outing, me?: string) => o.members.some(m => m.user_id === me);

// newest first, so the live one (if any) is at the top
export async function getOutings(): Promise<Outing[]> {
  const { data } = await supabase.from('outings').select(cols)
    .order('started_at', { ascending: false }).order('added_at', { referencedTable: 'outing_stops' })
    .order('joined_at', { referencedTable: 'outing_members' }).throwOnError();
  return data.map(toOuting);
}
// just the live one (src/live.ts keeps it current)
async function getLiveOuting(): Promise<Outing | null> {
  const [{ data }, me] = await Promise.all([supabase.from('outings').select(cols).is('ended_at', null)
    .order('added_at', { referencedTable: 'outing_stops' }).order('joined_at', { referencedTable: 'outing_members' })
    .throwOnError(), myId()]);
  return data.map(toOuting).find(o => isIn(o, me)) ?? null;
}
// its id, or undefined
async function liveOutingId() {
  const { data } = await supabase.from('outings').select('id, outing_members!inner(user_id)').is('ended_at', null)
    .eq('outing_members.user_id', await myId()).is('outing_members.left_at', null).maybeSingle().throwOnError();
  return data?.id as string | undefined;
}

// a friend's code, typed or scanned; the error says why it failed
export async function joinOuting(code: string) {
  const { error } = await supabase.rpc('join_outing', { code });
  if (error?.code === 'P0002') throw new Error('No live outing with that code. Check it, or ask for a new one.');
  if (error?.code === '23505') throw new Error("You're already in an outing. End or leave it first.");
  if (error) throw error;
}
// the owner's: they leave the group and the code changes, so they can't rejoin with it
export const removeMember = async (id: string, uid: string) =>
  void (await supabase.rpc('remove_member', { o: id, uid }).throwOnError());
// once it has a stop you stay in its History, else you're just gone (leave_outing in 20261202060000)
export const leaveOuting = async (id: string) => void (await supabase.rpc('leave_outing', { o: id }).throwOnError());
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
  const id = await liveOutingId();
  if (!id) throw error;
  return id;
}

// the live outing, starting one if there isn't (solo Go Here Next only)
const liveId = async () => (await liveOutingId()) ?? startOuting();

// "Go Here Next": adds the place to the group outing the screen showed, else the live one, starting one if there isn't.
// A group's id is checked first: if it ended meanwhile, a late tap fails instead of landing in a new solo outing
// (members) or the past one (the owner, whom the database lets tidy past stops).
// ponytail: check-then-insert race; an RPC requiring ended_at is null closes it if it ever matters
// A place already in it moves to the end (went back there), so it's where the next search starts.
export async function goHereNext(placeId: string, outingId?: string) {
  if (outingId && !(await supabase.from('outings').select('id').eq('id', outingId).is('ended_at', null).maybeSingle().throwOnError()).data)
    throw new Error('This outing has ended.');
  const outing_id = outingId ?? await liveId();
  await supabase.from('outing_stops').upsert({ outing_id, place_id: placeId }).throwOnError(); // the database stamps the time
}

// Voting on the next stop (outing_votes migration): suggestions in the live outing, most votes first, with who voted.
// Adding a stop clears them, so "Go to" the leader is just goHereNext.
export type Suggestion = { place_id: string; by: string; voters: string[] }; // by = who suggested it
async function getVote(outingId: string): Promise<Suggestion[]> {
  const { data } = await supabase.from('outing_suggestions').select('place_id, user_id, outing_votes(user_id)')
    .eq('outing_id', outingId).order('added_at').throwOnError();
  return data.map(s => ({ place_id: s.place_id, by: s.user_id, voters: s.outing_votes.map(v => v.user_id) }))
    .sort((a, b) => b.voters.length - a.voters.length);
}
// the spot the vote settled on: more than half the group, or everyone voted and it has the most (list is most votes
// first). Until then only the owner can add the next stop; the database checks the same (vote_settled, which also
// takes the tie-break's pick).
export function winner(list: Suggestion[], members: number) {
  const [a, b] = list, total = list.reduce((t, s) => t + s.voters.length, 0);
  return a && (a.voters.length * 2 > members || (total === members && a.voters.length > (b?.voters.length ?? 0))) ? a : undefined;
}
// everyone voted and the most votes are shared: the spots the owner's coin or wheel picks from
export const tied = (list: Suggestion[], members: number) => {
  const top = list[0]?.voters.length ?? 0, t = list.filter(s => s.voters.length === top);
  return t.length > 1 && list.reduce((n, s) => n + s.voters.length, 0) === members ? t : [];
};
// the server picks at random and saves it, so every phone shows the same result; again flips once more
export const breakTie = async (id: string, again = false) => void (await supabase.rpc('break_tie', { o: id, again }).throwOnError());
// the live outing and, in a group, what's up for its vote
export async function getLiveVote() {
  const outing = await getLiveOuting();
  return { outing, picks: outing && outing.members.length > 1 ? await getVote(outing.id) : [] };
}
// puts a place up for the live group's vote (never starts one). Suggesting it is your vote for it
// (moving any vote you'd cast), even if someone else suggested it first. Errors read as messages for the user.
export async function suggest(outing_id: string, placeId: string) {
  const { error } = await supabase.from('outing_suggestions').upsert({ outing_id, place_id: placeId }, { ignoreDuplicates: true });
  if (error?.message.includes('swaps')) throw new Error("You've changed your picks too often this round. Vote for one instead.");
  if (error?.code === '23514') throw new Error("You've suggested 3 spots this round. Vote for one instead.");
  if (error) throw new Error("Couldn't suggest it. Try again.");
  await vote(outing_id, placeId).catch(() => { throw new Error("Couldn't suggest it. Try again."); });
}
// your own suggestion only (the database checks); anyone's votes for it go too
export async function unsuggest(outingId: string, placeId: string) {
  // nothing deleted: not yours, or a new stop already cleared the round
  const { data, error } = await supabase.from('outing_suggestions').delete().eq('outing_id', outingId).eq('place_id', placeId).select('place_id');
  if (error || !data.length) throw new Error("Couldn't take it back. Try again.");
}
// placeId null takes your vote back
export const vote = async (outingId: string, placeId: string | null) => void (await (placeId
  ? supabase.from('outing_votes').upsert({ outing_id: outingId, place_id: placeId })
  : supabase.from('outing_votes').delete().eq('outing_id', outingId)).throwOnError());

// stops in the order visited. In a group each says who picked it (who suggested it, else who added it); the owner
// removes any stop, a member only their own while it's live (the database checks the same).
export async function stopsOf(outingId: string) {
  const me = await myId();
  const o = (await supabase.from('outings').select('user_id, ended_at, outing_members(user_id, name, left_at), outing_stops(place_id, user_id)')
    .eq('id', outingId).order('added_at', { referencedTable: 'outing_stops' }).single().throwOnError()).data;
  return o.outing_stops.map(s => {
    const who = nameOf(o.outing_members, s.user_id, me);
    return { id: s.place_id, note: o.outing_members.length > 1 && who ? `Picked by ${who}` : undefined,
      locked: o.user_id !== me && (s.user_id !== me || !!o.ended_at || !!o.outing_members.find(m => m.user_id === me)?.left_at) };
  });
}
export const endOuting = async (id: string) =>
  void (await supabase.from('outings').update({ ended_at: new Date().toISOString() }).eq('id', id).is('ended_at', null).throwOnError());
export const renameOuting = async (id: string, name: string) =>
  void (await supabase.from('outings').update({ name: name.trim() }).eq('id', id).throwOnError());
export const deleteOuting = async (id: string) => void (await supabase.from('outings').delete().eq('id', id).throwOnError());
// fails if nothing was removed: the database only lets a member remove stops they picked
export async function removeStop(outingId: string, placeId: string) {
  const { data } = await supabase.from('outing_stops').delete().eq('outing_id', outingId).eq('place_id', placeId).select('place_id').throwOnError();
  if (!data.length) throw new Error('not removed');
}

// where Explore's next search starts: set by Go Here Next / Find Next Spot, taken once by Explore when it's focused
let next: { latitude: number; longitude: number } | null = null;
export const setNextOrigin = (o: typeof next) => { next = o; };
export const takeNextOrigin = () => { const o = next; next = null; return o; };
supabase.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') next = null; }); // never hand one account's stop to the next
