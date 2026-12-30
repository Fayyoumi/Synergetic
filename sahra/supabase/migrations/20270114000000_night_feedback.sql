-- After-the-night feedback (Milestone 31): one rating (and an optional line) per person per room.
create table public.night_feedback (
  room_id uuid not null references public.rooms (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  rating text not null check (rating in ('great', 'ok', 'meh')),
  comment text check (char_length(comment) between 1 and 280),
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (room_id, profile_id)
);
create index night_feedback_created on public.night_feedback (created_at);

-- Only the server (service role) reads or writes it; the admin sees comments without names.
alter table public.night_feedback enable row level security;
revoke all on public.night_feedback from anon, authenticated;
