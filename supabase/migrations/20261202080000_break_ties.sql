-- Ties: once everyone has voted and two or more spots share the most votes, the vote never settled and only the owner
-- could move on. Now the owner can flip a coin (two spots) or spin a wheel (more). The server picks the winner at
-- random and saves it on the outing, so every phone shows the same result, and the vote counts as settled on it.
-- The saved pick lasts until someone changes their vote (or a new stop clears the round, which deletes the votes).
alter table outings add column tie_pick text;

create function break_tie(o uuid) returns text language plpgsql security definer set search_path = '' as $$
declare
  pick text;
begin
  -- locks the outing, so two taps can't pick twice
  select tie_pick into pick from public.outings where id = o and user_id = auth.uid() and ended_at is null for update;
  if not found then raise exception 'only the owner of a live outing breaks a tie' using errcode = '42501'; end if;
  if pick is not null then return pick; end if;
  with v as (select place_id, count(*) c from public.outing_votes where outing_id = o group by place_id),
       top as (select place_id from v where c = (select max(c) from v))
  select place_id into pick from top
   where (select count(*) from top) > 1
     and (select sum(c) from v) = (select count(*) from public.outing_members where outing_id = o and left_at is null)
   order by random() limit 1;
  if pick is null then raise exception 'there is no tie to break' using errcode = '22023'; end if;
  update public.outings set tie_pick = pick where id = o;
  return pick;
end $$;
revoke execute on function break_tie from public, anon;
grant execute on function break_tie to authenticated;

-- a changed vote reopens it (outings' own update reaches every phone by Realtime)
create function clear_tie_pick() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.outings set tie_pick = null where id = coalesce(new.outing_id, old.outing_id) and tie_pick is not null;
  return null;
end $$;
create trigger clear_tie_pick after insert or update or delete on outing_votes for each row execute function clear_tie_pick();

-- the saved pick settles the vote too (otherwise as in 20261202060000)
create or replace function vote_settled(o uuid, place text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(here * 2 > n or (total = n and here > others), false)
      or exists (select 1 from public.outings where id = o and tie_pick = place)
  from (select (select count(*) from public.outing_members where outing_id = o and left_at is null) n,
               count(*) filter (where place_id = place) here,
               count(*) total,
               coalesce(max(c) filter (where place_id <> place), 0) others
        from (select place_id, count(*) over (partition by place_id) c from public.outing_votes where outing_id = o) v) x
$$;
