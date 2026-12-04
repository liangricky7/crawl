-- The owner can flip the coin (or spin the wheel) again. break_tie used to hand back the saved pick; with again it
-- picks anew. Each flip is stamped (tie_flipped_at), so phones replay the animation even when it lands on the same spot.
alter table outings add column tie_flipped_at timestamptz;

drop function break_tie(uuid);
create function break_tie(o uuid, again boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare
  pick text;
begin
  -- locks the outing, so two taps can't pick twice
  select tie_pick into pick from public.outings where id = o and user_id = auth.uid() and ended_at is null for update;
  if not found then raise exception 'only the owner of a live outing breaks a tie' using errcode = '42501'; end if;
  if pick is not null and not again then return pick; end if;
  with v as (select place_id, count(*) c from public.outing_votes where outing_id = o group by place_id),
       top as (select place_id from v where c = (select max(c) from v))
  select place_id into pick from top
   where (select count(*) from top) > 1
     and (select sum(c) from v) = (select count(*) from public.outing_members where outing_id = o and left_at is null)
   order by random() limit 1;
  if pick is null then raise exception 'there is no tie to break' using errcode = '22023'; end if;
  update public.outings set tie_pick = pick, tie_flipped_at = clock_timestamp() where id = o;
  return pick;
end $$;
revoke execute on function break_tie from public, anon;
grant execute on function break_tie to authenticated;
