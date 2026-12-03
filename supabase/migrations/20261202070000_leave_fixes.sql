-- Review fixes for 20261202060000_leave_keeps_history.

-- 1. Removing an outing you'd left early from History did nothing while it was still live: leave_outing only
--    marked you gone again. Now only someone still in it is marked; anyone else is deleted.
create or replace function leave_outing(o uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if exists (select 1 from public.outings where id = o and user_id = me) then
    raise exception 'the owner ends the outing instead' using errcode = '42501';
  end if;
  delete from public.outing_votes where outing_id = o and user_id = me;
  if exists (select 1 from public.outings where id = o and ended_at is null)
     and exists (select 1 from public.outing_stops where outing_id = o)
     and exists (select 1 from public.outing_members where outing_id = o and user_id = me and left_at is null) then
    update public.outing_members set left_at = now() where outing_id = o and user_id = me;
  else
    delete from public.outing_members where outing_id = o and user_id = me;
  end if;
end $$;

-- 2. People who left still read the group's suggestions and votes. History needs only the outing, its stops and
--    who came, so those keep my_outings().
create function my_current_outings() returns setof uuid language sql stable security definer set search_path = '' as $$
  select outing_id from public.outing_members where user_id = (select auth.uid()) and left_at is null
$$;
alter policy "members see suggestions" on outing_suggestions using (outing_id = any (array(select my_current_outings())));
alter policy "members see votes" on outing_votes using (outing_id = any (array(select my_current_outings())));
