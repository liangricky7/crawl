-- Taking a suggestion back (20261202020000) freed a pick, so suggest / take back / suggest again had no limit, and every
-- phone in the group spends a billed Details call on each new suggestion. A per-round tally on your membership caps it:
-- 3 live picks (cap_suggestions) and 6 suggestions in all, so 3 swaps. No update policy on outing_members, so only
-- these security definer triggers write it.
alter table outing_members add column round_suggestions int not null default 0;

create or replace function cap_suggestions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.outing_id::text || new.user_id::text));
  if (select count(*) from public.outing_suggestions where outing_id = new.outing_id and user_id = new.user_id) > 3 then
    raise exception 'three suggestions each per round' using errcode = '23514';
  end if;
  update public.outing_members set round_suggestions = round_suggestions + 1
    where outing_id = new.outing_id and user_id = new.user_id;
  if (select round_suggestions from public.outing_members where outing_id = new.outing_id and user_id = new.user_id) > 6 then
    raise exception 'too many swaps this round' using errcode = '23514';
  end if;
  return null;
end $$;

-- a new stop starts the next round: suggestions, votes and tallies clear
create or replace function clear_votes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.outing_suggestions where outing_id = new.outing_id;
  update public.outing_members set round_suggestions = 0 where outing_id = new.outing_id and round_suggestions > 0;
  return new;
end $$;
