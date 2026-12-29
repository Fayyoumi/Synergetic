-- Groups (جماعات): a set of friends who play together. Invite links, the next
-- gathering, the group's titles. Every write goes through server routes now.

alter table public.groups
  add column invite_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  add column next_gathering_at timestamptz;

-- Clients read their groups; they no longer write them directly.
drop policy groups_insert on public.groups;
drop policy groups_update on public.groups;
drop policy groups_delete on public.groups;
drop policy group_members_insert on public.group_members;
drop policy group_members_delete on public.group_members;
revoke insert, update, delete on public.groups, public.group_members from anon, authenticated;
-- The invite link is for members (the server hands it out), never a column anyone can list.
revoke select on public.groups from anon, authenticated;
grant select (id, name, owner_id, created_at, next_gathering_at) on public.groups to authenticated;

-- Join a group, never past p_max members (the group row is locked).
create function public.group_join(p_group uuid, p_profile uuid, p_max int) returns text
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform 1 from public.groups where id = p_group for update;
  if not found then return 'not_found'; end if;
  if exists (select 1 from public.group_members where group_id = p_group and profile_id = p_profile) then
    return 'member';
  end if;
  select count(*) into n from public.group_members where group_id = p_group;
  if n >= p_max then return 'full'; end if;
  insert into public.group_members (group_id, profile_id) values (p_group, p_profile);
  return 'ok';
end;
$$;
revoke all on function public.group_join(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.group_join(uuid, uuid, int) to service_role;

-- When the owner leaves (or deletes their data), the longest-standing member takes over;
-- the last member out removes the group.
create function public.handle_group_member_left() returns trigger
language plpgsql security definer set search_path = '' as $$
declare heir uuid;
begin
  if not exists (select 1 from public.groups where id = old.group_id) then return old; end if;
  if not exists (select 1 from public.group_members where group_id = old.group_id) then
    delete from public.groups where id = old.group_id;
    return old;
  end if;
  if old.role = 'owner' then
    select profile_id into heir from public.group_members
      where group_id = old.group_id order by joined_at, profile_id limit 1;
    update public.group_members set role = 'owner' where group_id = old.group_id and profile_id = heir;
    update public.groups set owner_id = heir where id = old.group_id;
  end if;
  return old;
end;
$$;
create trigger on_group_member_left
  after delete on public.group_members
  for each row execute function public.handle_group_member_left();

create index rooms_group on public.rooms (group_id) where group_id is not null;
