-- Outings: an ordered run of stops, live until ended. Like lists, only Google place IDs are stored.

create table outings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 60),
  started_at timestamptz not null default now(),
  ended_at timestamptz -- null = happening now
);
create index on outings (user_id);
create unique index one_live_outing on outings (user_id) where ended_at is null;

create table outing_stops (
  outing_id uuid not null references outings on delete cascade,
  place_id text not null check (length(place_id) < 300),
  added_at timestamptz not null default now(), -- stop order
  primary key (outing_id, place_id)
);
create index on outing_stops (place_id);

alter table outings enable row level security;
alter table outing_stops enable row level security;

create policy "own outings" on outings for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own outing stops" on outing_stops for all
  using (exists (select 1 from outings where id = outing_id and user_id = (select auth.uid())))
  with check (exists (select 1 from outings where id = outing_id and user_id = (select auth.uid())));
