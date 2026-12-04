-- Review fixes for 20261202080000_break_ties.
-- 1. A vote cast while the owner was flipping could leave a pick that's no longer tied: the clear skipped an outing
--    whose pick was still empty, so it never waited for the flip. Clearing every time waits for it, then clears.
create or replace function clear_tie_pick() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.outings set tie_pick = null where id = coalesce(new.outing_id, old.outing_id);
  return null;
end $$;

-- 2. Someone joining (or coming back) hasn't voted, so the group is no longer all voted and tied.
create trigger clear_tie_pick after insert or update of left_at on outing_members for each row execute function clear_tie_pick();
