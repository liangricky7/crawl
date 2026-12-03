-- Realtime for outings: the app listens for a friend joining, suggesting, voting or adding a stop instead of polling.
-- Row-level security still decides who hears inserts and updates; deletes reach every listener with only the
-- primary key, which the app checks against its own outing (src/live.ts).
alter publication supabase_realtime add table outings, outing_members, outing_stops, outing_suggestions, outing_votes;
