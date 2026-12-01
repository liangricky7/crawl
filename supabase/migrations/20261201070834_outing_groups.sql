-- Groups (v2b): a group is the people in a live outing. The owner shares its join code (or QR); joining makes you a
-- member, and members see the outing and its stops and can add or remove stops. Only the owner renames, ends or
-- deletes it. The code stops working when the outing ends. Everyone is in at most one live outing.

-- 8 characters without look-alikes (0/O, 1/I), e.g. K7QM-3XPA. Bytes 8-15 of a v4 UUID: their low 5 bits are random.
create function gen_join_code() returns text language sql volatile set search_path = '' as $$
  select left(c, 4) || '-' || right(c, 4) from (
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1), '' order by i) c
    from (select uuid_send(gen_random_uuid()) b) r, generate_series(8, 15) i
  ) x
$$;
alter table outings add column join_code text not null unique default gen_join_code();

create table outing_members (
  outing_id uuid not null references outings on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  name text not null, -- shown to the group; copied at join (Google name, else the part of the email before @)
  joined_at timestamptz not null default now(),
  primary key (outing_id, user_id)
);
create index on outing_members (user_id);

-- other users' names live in auth.users, which the app can't read
create function member_name(uid uuid) returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce(nullif(raw_user_meta_data->>'full_name', ''), split_part(email, '@', 1)), 60) from auth.users where id = uid
$$;
revoke execute on function member_name from public, anon, authenticated;

-- security definer so policies on outing_members can ask about outing_members without recursing
create function is_member(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outing_members where outing_id = o and user_id = (select auth.uid()))
$$;

create function in_live_outing(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outing_members m join public.outings o on o.id = m.outing_id where m.user_id = uid and o.ended_at is null)
$$;
revoke execute on function in_live_outing from public, anon, authenticated;

-- the owner is a member too; 23505 like one_live_outing, so the app's "use the live one" fallback covers it
create function add_outing_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.in_live_outing(new.user_id) then
    raise exception 'already in a live outing' using errcode = '23505';
  end if;
  insert into public.outing_members (outing_id, user_id, name) values (new.id, new.user_id, public.member_name(new.user_id));
  return new;
end $$;
create trigger add_owner after insert on outings for each row execute function add_outing_owner();
insert into outing_members (outing_id, user_id, name) select id, user_id, member_name(user_id) from outings;

-- joining needs a function: a non-member can't see the outing to look its code up
create function join_outing(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id into o from public.outings where join_code = upper(trim(code)) and ended_at is null;
  if o is null then raise exception 'no live outing with that code' using errcode = 'P0002'; end if;
  if exists (select 1 from public.outing_members where outing_id = o and user_id = me) then return o; end if;
  if public.in_live_outing(me) then raise exception 'already in a live outing' using errcode = '23505'; end if;
  insert into public.outing_members (outing_id, user_id, name) values (o, me, public.member_name(me));
  return o;
end $$;
revoke execute on function join_outing from public, anon;
grant execute on function join_outing to authenticated;

drop policy "own outings" on outings;
drop policy "own outing stops" on outing_stops;
-- the owner check also covers insert ... returning, which runs before the trigger adds the owner as a member
create policy "members see outings" on outings for select using (user_id = (select auth.uid()) or is_member(id));
create policy "start outings" on outings for insert with check (user_id = (select auth.uid()));
create policy "owner edits outings" on outings for update
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner deletes outings" on outings for delete using (user_id = (select auth.uid()));
create policy "members edit stops" on outing_stops for all using (is_member(outing_id)) with check (is_member(outing_id));
create policy "members see members" on outing_members for select using (is_member(outing_id));
-- leave; the owner can't (they end or delete it instead). Joining goes through join_outing.
create policy "members leave" on outing_members for delete
  using (user_id = (select auth.uid()) and not exists (select 1 from outings where id = outing_id and user_id = (select auth.uid())));
alter table outing_members enable row level security;
