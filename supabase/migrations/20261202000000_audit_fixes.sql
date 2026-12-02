-- Fixes from the security and cost audit.

-- 1. Starting an outing only names it. Choosing join_code turned inserts into a bulk "does this code exist?" oracle
--    (a unique-violation means it does, then join_outing gets you in); started_at/ended_at/id too.
revoke insert on outings from anon, authenticated;
grant insert (name) on outings to authenticated;
alter table outings add constraint name_not_blank check (btrim(name) <> '') not valid;

-- 2. Everyone gets a name: someone signed up without an email or full name used to fail to start or join.
create or replace function member_name(uid uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select left(coalesce(nullif(raw_user_meta_data->>'full_name', ''), nullif(split_part(email, '@', 1), '')), 60)
                   from auth.users where id = uid), 'Guest')
$$;

-- 3. Each stop remembers who picked it: whoever suggested it, else whoever added it. The owner removes any stop,
--    a member only their own (they'd added them through a vote, so they couldn't wipe the group's picks).
--    Existing stops go to the owner; triggers are off so the backfill doesn't clear live rounds.
alter table outing_stops add column user_id uuid references auth.users on delete set null;
alter table outing_stops disable trigger user;
update outing_stops s set user_id = o.user_id from outings o where o.id = s.outing_id;
alter table outing_stops enable trigger user;

-- order and authorship come from the database, not each phone (skewed or spoofed added_at, someone else's user_id)
create function stamp_stop() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.outing_id, new.place_id) is distinct from (old.outing_id, old.place_id) then
    raise exception 'a stop stays in its outing' using errcode = '42501';
  end if;
  new.added_at := clock_timestamp();
  new.user_id := coalesce((select user_id from public.outing_suggestions where outing_id = new.outing_id and place_id = new.place_id),
                          auth.uid(), (select user_id from public.outings where id = new.outing_id));
  return new;
end $$;
create trigger stamp_stop before insert or update on outing_stops for each row execute function stamp_stop();

create policy "owner or picker removes stops" on outing_stops as restrictive for delete using (
  user_id = (select auth.uid()) or exists (select 1 from outings o where o.id = outing_id and o.user_id = (select auth.uid())));

-- 4. Going to the place the group is already at changes nothing: a second "Go to" from another phone used to fail
--    ("still voting", the first tap had cleared the votes), and a stale owner tap wiped the next round's suggestions.
--    Named "a_" so it runs first (same-event triggers fire in name order).
create function skip_latest_stop() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.place_id = (select place_id from public.outing_stops where outing_id = old.outing_id order by added_at desc limit 1) then
    return null; -- skips this row's update: no re-stamp, no clear_votes
  end if;
  return new;
end $$;
create trigger a_skip_latest_stop before update on outing_stops for each row execute function skip_latest_stop();
create or replace function check_vote() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not exists (select 1 from public.outings where id = new.outing_id and user_id = (select auth.uid()))
     and not coalesce(public.vote_settled(new.outing_id, new.place_id), false)
     -- an upsert runs insert triggers before it finds the existing row, so the latest stop passes here too
     and new.place_id is distinct from (select place_id from public.outing_stops where outing_id = new.outing_id
                                         order by added_at desc limit 1) then
    raise exception 'the group is still voting on the next stop' using errcode = '42501';
  end if;
  return new;
end $$;

-- 5. Suggestions: three per member per round, only Google-shaped IDs, server time. One member could add thousands
--    and every phone in the group spent a billed Details call on each. Backing someone else's is a vote, not a cap.
drop policy "members suggest" on outing_suggestions;
create policy "members suggest" on outing_suggestions for insert
  with check (user_id = (select auth.uid()) and in_live_group(outing_id) and place_id ~ '^[A-Za-z0-9_-]+$');
-- after the statement's rows land, so a many-row insert counts too
create function cap_suggestions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.outing_suggestions where outing_id = new.outing_id and user_id = new.user_id) > 3 then
    raise exception 'three suggestions each per round' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger cap_suggestions after insert on outing_suggestions for each row execute function cap_suggestions();
create function stamp_added_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.added_at := clock_timestamp();
  return new;
end $$;
create trigger stamp_added_at before insert or update on outing_suggestions for each row execute function stamp_added_at();

-- 6. The owner can remove someone (a leaked code, a stranger) while the outing is live. The code changes too, so
--    they can't just rejoin; their vote goes with them.
create function remove_member(o uuid, uid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if uid = auth.uid() or not exists (select 1 from public.outings where id = o and user_id = auth.uid() and ended_at is null) then
    raise exception 'only the owner removes members, while the outing is live' using errcode = '42501';
  end if;
  delete from public.outing_members where outing_id = o and user_id = uid;
  update public.outings set join_code = public.gen_join_code() where id = o;
end $$;
revoke execute on function remove_member from public, anon;
grant execute on function remove_member to authenticated;

-- 7. A join landing while the owner ends the outing put the joiner into the ended one. "for share" waits for the
--    owner's update and re-checks ended_at, so the join fails cleanly instead.
create or replace function join_outing(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  select id into o from public.outings where join_code = upper(trim(code)) and ended_at is null for share;
  if o is null then raise exception 'no live outing with that code' using errcode = 'P0002'; end if;
  if exists (select 1 from public.outing_members where outing_id = o and user_id = me) then return o; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if public.in_live_outing(me) then raise exception 'already in a live outing' using errcode = '23505'; end if;
  insert into public.outing_members (outing_id, user_id, name) values (o, me, public.member_name(me));
  return o;
end $$;

-- 8. Policies look up "my outings" once per query, not is_member() once per row: per-row checks turned every
--    unfiltered read (the Outings tab, the live outing, the vote banner) into a scan of the whole table.
create function my_outings() returns setof uuid language sql stable security definer set search_path = '' as $$
  select outing_id from public.outing_members where user_id = (select auth.uid())
$$;
alter policy "members see outings" on outings using (user_id = (select auth.uid()) or id = any (array(select my_outings())));
alter policy "members see members" on outing_members using (outing_id = any (array(select my_outings())));
alter policy "members see stops" on outing_stops using (outing_id = any (array(select my_outings())));
alter policy "members edit live stops" on outing_stops using (outing_id = any (array(select my_outings())) and exists (
  select 1 from outings o where o.id = outing_id and (o.ended_at is null or o.user_id = (select auth.uid()))));
alter policy "members see suggestions" on outing_suggestions using (outing_id = any (array(select my_outings())));
alter policy "members see votes" on outing_votes using (outing_id = any (array(select my_outings())));
alter policy "members vote" on outing_votes
  using (outing_id = any (array(select my_outings())) and user_id = (select auth.uid()) and in_live_group(outing_id));
