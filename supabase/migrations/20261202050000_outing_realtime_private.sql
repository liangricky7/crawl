-- 20261202040000 published the member, stop, suggestion and vote tables. Row-level security doesn't filter Realtime
-- deletes, so any signed-in user could listen and see every outing's leaves, removals and vote changes as
-- (outing_id, user_id) pairs: who goes out with whom. Only outings stays published now. A change to any of its
-- rows stamps outings.changed_at, and members hear that as an update, which row-level security does filter.
alter publication supabase_realtime drop table outing_members, outing_stops, outing_suggestions, outing_votes;

alter table outings add column changed_at timestamptz;

create function touch_outing() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.outings set changed_at = now() where id = old.outing_id;
  else
    update public.outings set changed_at = now() where id = new.outing_id;
  end if;
  return null;
end $$;

create trigger touch_outing after insert or update or delete on outing_members for each row execute function touch_outing();
create trigger touch_outing after insert or update or delete on outing_stops for each row execute function touch_outing();
create trigger touch_outing after insert or update or delete on outing_suggestions for each row execute function touch_outing();
create trigger touch_outing after insert or update or delete on outing_votes for each row execute function touch_outing();
