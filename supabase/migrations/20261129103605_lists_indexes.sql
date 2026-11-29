-- loading my lists and deleting a user filter by user_id; the Saved index only covers saved rows
create index on lists (user_id);
-- the Save sheet asks which of my lists already hold a place
create index on list_places (place_id);
