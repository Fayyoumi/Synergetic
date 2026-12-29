-- Secret prompts answered before a gathering, from the group's page. They wait here
-- (no client access at all) and move into the room when the group's night starts
-- "Who among us?". Unused answers are deleted after 30 days, or when the person leaves.

create table public.group_prompt_answers (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  prompt_id text not null references public.prompts (id) on delete cascade,
  answer_text text not null check (char_length(answer_text) <= 280),
  flagged boolean not null default false,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '30 days',
  unique (group_id, profile_id, prompt_id)
);
create index on public.group_prompt_answers (delete_after);
alter table public.group_prompt_answers enable row level security;
revoke all on public.group_prompt_answers from anon, authenticated;

-- The nightly purge covers early answers too.
create or replace function public.purge_expired_prompt_answers() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer; m integer;
begin
  delete from public.prompt_answers where delete_after < now() and not saved_by_group;
  get diagnostics n = row_count;
  delete from public.group_prompt_answers where delete_after < now();
  get diagnostics m = row_count;
  return n + m;
end;
$$;

-- Leaving a group takes your unused early answers with you.
create function public.handle_group_member_left_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.group_prompt_answers where group_id = old.group_id and profile_id = old.profile_id;
  return old;
end;
$$;
create trigger on_group_member_left_answers
  after delete on public.group_members
  for each row execute function public.handle_group_member_left_answers();
