-- Review fixes for voting.

-- 1. A spot nobody voted for counted as null, which made the check pass once everyone had voted: a member could add
--    any stop. Counts now default to 0, and a null result still blocks.
create or replace function vote_settled(o uuid, place text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(here * 2 > n or (total = n and here > others), false)
  from (select (select count(*) from public.outing_members where outing_id = o) n,
               count(*) filter (where place_id = place) here,
               count(*) total,
               coalesce(max(c) filter (where place_id <> place), 0) others
        from (select place_id, count(*) over (partition by place_id) c from public.outing_votes where outing_id = o) v) x
$$;

-- 2. No signed-in user (SQL editor, service role, seeds) isn't a member adding a stop, so it skips the check.
create or replace function check_vote() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not exists (select 1 from public.outings where id = new.outing_id and user_id = (select auth.uid()))
     and not coalesce(public.vote_settled(new.outing_id, new.place_id), false) then
    raise exception 'the group is still voting on the next stop' using errcode = '42501';
  end if;
  return new;
end $$;

-- 3. Only a new stop clears the round: members could delete anyone's suggestion (and its votes) directly.
create or replace function clear_votes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.outing_suggestions where outing_id = new.outing_id;
  return new;
end $$;
drop policy "members clear suggestions" on outing_suggestions;
