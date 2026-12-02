-- The three-a-round cap counted without a lock, so suggestions sent at the same moment each saw only their own row
-- and all got in. A lock per member per outing makes each count wait for the one before it to commit.
create or replace function cap_suggestions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.outing_id::text || new.user_id::text));
  if (select count(*) from public.outing_suggestions where outing_id = new.outing_id and user_id = new.user_id) > 3 then
    raise exception 'three suggestions each per round' using errcode = '23514';
  end if;
  return null;
end $$;
