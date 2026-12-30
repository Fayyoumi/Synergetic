-- "Who's coming?" (Milestone 36): one answer per member per group, for a given gathering time.
-- An answer given for an older time no longer counts. No client access at all (server only).
create table public.gathering_rsvps (
  group_id uuid not null references public.groups (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  gathering_at timestamptz not null,
  answer text not null check (answer in ('going', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (group_id, profile_id)
);
alter table public.gathering_rsvps enable row level security;
revoke all on public.gathering_rsvps from anon, authenticated;

-- Leaving the group takes your answer with you.
create function public.handle_group_member_left_rsvp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.gathering_rsvps where group_id = old.group_id and profile_id = old.profile_id;
  return old;
end;
$$;
create trigger on_group_member_left_rsvp
  after delete on public.group_members
  for each row execute function public.handle_group_member_left_rsvp();
