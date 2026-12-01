-- Voting (v2c): while an outing is live, members suggest places for the next stop and each has one vote.
-- Anyone in the group adds a stop (usually the leader) and that ends the round: the suggestions and votes clear.

-- a live outing you're in; security definer like is_member, so policies can ask without recursing
create function in_live_group(o uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_member(o) and exists (select 1 from public.outings where id = o and ended_at is null)
$$;

create table outing_suggestions (
  outing_id uuid not null references outings on delete cascade,
  place_id text not null check (length(place_id) < 300),
  user_id uuid not null default auth.uid() references auth.users on delete cascade, -- who suggested it
  added_at timestamptz not null default now(),
  primary key (outing_id, place_id)
);

create table outing_votes (
  outing_id uuid not null,
  user_id uuid not null default auth.uid(),
  place_id text not null,
  primary key (outing_id, user_id), -- one vote each; voting again moves it
  foreign key (outing_id, place_id) references outing_suggestions on delete cascade,
  foreign key (outing_id, user_id) references outing_members on delete cascade -- leaving takes your vote with you
);

alter table outing_suggestions enable row level security;
alter table outing_votes enable row level security;

create policy "members see suggestions" on outing_suggestions for select using (is_member(outing_id));
create policy "members suggest" on outing_suggestions for insert
  with check (user_id = (select auth.uid()) and in_live_group(outing_id));
create policy "members clear suggestions" on outing_suggestions for delete using (in_live_group(outing_id));

create policy "members see votes" on outing_votes for select using (is_member(outing_id));
create policy "members vote" on outing_votes for all
  using (user_id = (select auth.uid()) and in_live_group(outing_id))
  with check (user_id = (select auth.uid()) and in_live_group(outing_id));

-- a new stop (Go to the winner, or Go Here Next) starts the next round
create function clear_votes() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.outing_suggestions where outing_id = new.outing_id;
  return new;
end $$;
create trigger clear_votes after insert or update on outing_stops for each row execute function clear_votes();
