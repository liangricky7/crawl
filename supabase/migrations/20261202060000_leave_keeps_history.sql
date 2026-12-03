-- Leaving a live outing deleted your membership, so it vanished from your History even after you'd been to its
-- stops. Now leaving once it has a stop marks you gone (left_at): you still see it as a past outing, but it isn't
-- your live one any more, you can't add stops, suggest or vote, and the vote stops counting you. Leaving before any
-- stop, or leaving one that's already over, still deletes you. And an outing that ends with no stops is deleted:
-- there's nothing to remember.
alter table outing_members add column left_at timestamptz;

-- still in it (live checks: in_live_group); reading goes through my_outings, which keeps people who left
create or replace function is_member(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outing_members where outing_id = o and user_id = (select auth.uid()) and left_at is null)
$$;

-- someone who left can start or join another
create or replace function in_live_outing(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outing_members m join public.outings o on o.id = m.outing_id
                 where m.user_id = uid and m.left_at is null and o.ended_at is null)
$$;

-- only people still in it settle the vote
create or replace function vote_settled(o uuid, place text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(here * 2 > n or (total = n and here > others), false)
  from (select (select count(*) from public.outing_members where outing_id = o and left_at is null) n,
               count(*) filter (where place_id = place) here,
               count(*) total,
               coalesce(max(c) filter (where place_id <> place), 0) others
        from (select place_id, count(*) over (partition by place_id) c from public.outing_votes where outing_id = o) v) x
$$;

-- members still in it edit live stops; the owner can still tidy past ones
alter policy "members edit live stops" on outing_stops
  using (in_live_group(outing_id) or exists (select 1 from outings o where o.id = outing_id and o.user_id = (select auth.uid())))
  with check (in_live_group(outing_id) or exists (select 1 from outings o where o.id = outing_id and o.user_id = (select auth.uid())));

-- coming back with the code puts you back in
create or replace function join_outing(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  select id into o from public.outings where join_code = upper(trim(code)) and ended_at is null for share;
  if o is null then raise exception 'no live outing with that code' using errcode = 'P0002'; end if;
  if exists (select 1 from public.outing_members where outing_id = o and user_id = me and left_at is null) then return o; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  if public.in_live_outing(me) then raise exception 'already in a live outing' using errcode = '23505'; end if;
  insert into public.outing_members (outing_id, user_id, name) values (o, me, public.member_name(me))
    on conflict (outing_id, user_id) do update set left_at = null;
  return o;
end $$;

-- a member leaves (the owner ends or deletes instead); your vote goes with you either way
create function leave_outing(o uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if exists (select 1 from public.outings where id = o and user_id = me) then
    raise exception 'the owner ends the outing instead' using errcode = '42501';
  end if;
  delete from public.outing_votes where outing_id = o and user_id = me;
  if exists (select 1 from public.outings where id = o and ended_at is null)
     and exists (select 1 from public.outing_stops where outing_id = o) then
    update public.outing_members set left_at = now() where outing_id = o and user_id = me and left_at is null;
  else
    delete from public.outing_members where outing_id = o and user_id = me;
  end if;
end $$;
revoke execute on function leave_outing from public, anon;
grant execute on function leave_outing to authenticated;

create function drop_empty_outing() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.outing_stops where outing_id = new.id) then
    delete from public.outings where id = new.id;
  end if;
  return null;
end $$;
create trigger drop_empty_outing after update of ended_at on outings for each row
  when (old.ended_at is null and new.ended_at is not null) execute function drop_empty_outing();
