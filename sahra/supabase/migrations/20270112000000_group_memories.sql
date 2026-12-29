-- Group memories: after a group's night, an author may keep their own secret answers in
-- the group's history (prompt_answers.saved_by_group, which the nightly purge spares).
-- Only the author decides (server route). Leaving the group takes them back out, so they
-- go back to the 30-day purge.

create function public.handle_group_member_left_memories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.prompt_answers pa set saved_by_group = false
    from public.room_players rp, public.rooms r
    where pa.room_player_id = rp.id and rp.room_id = r.id
      and rp.profile_id = old.profile_id and r.group_id = old.group_id
      and pa.saved_by_group;
  return old;
end;
$$;
create trigger on_group_member_left_memories
  after delete on public.group_members
  for each row execute function public.handle_group_member_left_memories();
