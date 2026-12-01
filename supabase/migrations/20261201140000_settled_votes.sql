-- In a group the vote decides the next stop: a member adds a stop only once the vote has settled on it (more than half
-- the group, or everyone voted and it has the most). The owner can always add one: their call when the group can't
-- decide, or doesn't care.
create function vote_settled(o uuid, place text) returns boolean language sql stable security definer set search_path = '' as $$
  with n as (select count(*) as members from public.outing_members where outing_id = o),
       v as (select place_id, count(*) as votes from public.outing_votes where outing_id = o group by place_id)
  select coalesce((select votes from v where place_id = place), 0) * 2 > (select members from n)
      or ((select coalesce(sum(votes), 0) from v) = (select members from n)
          and (select votes from v where place_id = place) > coalesce((select max(votes) from v where place_id <> place), 0))
$$;
revoke execute on function vote_settled from public, anon, authenticated;

create function check_vote() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.outings where id = new.outing_id and user_id = (select auth.uid()))
     and not public.vote_settled(new.outing_id, new.place_id) then
    raise exception 'the group is still voting on the next stop' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger check_vote before insert or update on outing_stops for each row execute function check_vote();
