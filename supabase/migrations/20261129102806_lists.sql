-- Lists. The app reads and writes these directly; row-level security keeps each user to their own rows.
-- Only Google place IDs are stored: Google's terms don't allow keeping names, photos or hours.

create table lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 60),
  saved boolean not null default false, -- the built-in "Saved" list
  created_at timestamptz not null default now()
);
create unique index one_saved_list on lists (user_id) where saved;

create table list_places (
  list_id uuid not null references lists on delete cascade,
  place_id text not null check (length(place_id) < 300),
  added_at timestamptz not null default now(),
  primary key (list_id, place_id)
);

alter table lists enable row level security;
alter table list_places enable row level security;

create policy "own lists" on lists for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own list places" on list_places for all
  using (exists (select 1 from lists where id = list_id and user_id = (select auth.uid())))
  with check (exists (select 1 from lists where id = list_id and user_id = (select auth.uid())));
