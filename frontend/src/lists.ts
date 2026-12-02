import { supabase } from './auth';

// Straight to Supabase; row-level security (supabase/migrations) keeps each user to their own lists.
export type List = { id: string; name: string; saved: boolean; count: number };

// Saved first, then custom lists oldest first. Creates the built-in Saved list the first time.
export async function getLists(retried = false): Promise<List[]> {
  const { data: rows } = await supabase.from('lists').select('id, name, saved, list_places(count)').order('saved', { ascending: false }).order('created_at').throwOnError();
  if (!rows.some(l => l.saved)) {
    // once only: if it still isn't visible (a policy change), fail instead of looping over the network
    if (retried) throw new Error('Saved list missing');
    const { error } = await supabase.from('lists').insert({ name: 'Saved', saved: true });
    // 23505 = another call (double tap, other device) made it first; either way it exists now
    if (error && error.code !== '23505') throw error;
    return getLists(true);
  }
  return rows.map(({ list_places, ...l }) => ({ ...l, count: list_places[0]?.count ?? 0 }));
}

export const createList = async (name: string) =>
  (await supabase.from('lists').insert({ name: name.trim() }).select('id').single().throwOnError()).data.id as string;
export const renameList = async (id: string, name: string) =>
  void (await supabase.from('lists').update({ name: name.trim() }).eq('id', id).throwOnError());
export const deleteList = async (id: string) => void (await supabase.from('lists').delete().eq('id', id).throwOnError());

// place IDs only (Google's terms), newest first
export const listPlaces = async (listId: string) =>
  (await supabase.from('list_places').select('place_id').eq('list_id', listId).order('added_at', { ascending: false }).throwOnError()).data.map(r => ({ id: r.place_id }));
// which of my lists already hold this place
export const listsWith = async (placeId: string) =>
  new Set((await supabase.from('list_places').select('list_id').eq('place_id', placeId).throwOnError()).data.map(r => r.list_id));

export const addPlace = async (listId: string, placeId: string) =>
  void (await supabase.from('list_places').upsert({ list_id: listId, place_id: placeId }, { ignoreDuplicates: true }).throwOnError());
export const removePlace = async (listId: string, placeId: string) =>
  void (await supabase.from('list_places').delete().eq('list_id', listId).eq('place_id', placeId).throwOnError());
