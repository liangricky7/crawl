-- Members take back their own suggestion while the round is open; votes for it go with it (on delete cascade).
-- Only your own: 20261201160000 dropped the old policy because it let anyone delete anyone's.
create policy "members take back their suggestions" on outing_suggestions for delete
  using (user_id = (select auth.uid()) and in_live_group(outing_id));
