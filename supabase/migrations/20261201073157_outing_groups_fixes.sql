-- Review fixes for outing_groups.

-- 1. One live outing per person, even when a join and a start (or two joins) land at the same moment: each takes a
--    per-user lock before checking, so the second waits and then sees the first.
create or replace function add_outing_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  if public.in_live_outing(new.user_id) then
    raise exception 'already in a live outing' using errcode = '23505';
  end if;
  insert into public.outing_members (outing_id, user_id, name) values (new.id, new.user_id, public.member_name(new.user_id));
  return new;
end $$;

create or replace function join_outing(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  select id into o from public.outings where join_code = upper(trim(code)) and ended_at is null;
  if o is null then raise exception 'no live outing with that code' using errcode = 'P0002'; end if;
  if exists (select 1 from public.outing_members where outing_id = o and user_id = me) then return o; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if public.in_live_outing(me) then raise exception 'already in a live outing' using errcode = '23505'; end if;
  insert into public.outing_members (outing_id, user_id, name) values (o, me, public.member_name(me));
  return o;
end $$;

-- 2. The owner only renames or ends: no changing the join code, owner or start time, and an ended outing stays
--    ended (reopening would revive its code and could put its members in two live outings).
revoke update on outings from anon, authenticated;
grant update (name, ended_at) on outings to authenticated;
create function keep_ended() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.ended_at is not null and new.ended_at is distinct from old.ended_at then
    raise exception 'an ended outing stays ended' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger keep_ended before update on outings for each row execute function keep_ended();

-- 3. Members edit stops only while the outing is live (reading is below); the owner can still tidy past ones.
drop policy "members edit stops" on outing_stops;
create policy "members edit live stops" on outing_stops for all
  using (is_member(outing_id) and exists (
    select 1 from outings o where o.id = outing_id and (o.ended_at is null or o.user_id = (select auth.uid()))))
  with check (is_member(outing_id) and exists (
    select 1 from outings o where o.id = outing_id and (o.ended_at is null or o.user_id = (select auth.uid()))));
-- policies add up, so members still see a past outing's stops
create policy "members see stops" on outing_stops for select using (is_member(outing_id));
