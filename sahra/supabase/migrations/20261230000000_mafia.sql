-- Milestone 12: Mafia. Roles and the whole game live in rooms.game_state (unreadable by
-- clients). Each night choice and day vote is one row here, written by the server only,
-- so a dozen phones acting at once never fight over the room's state version.
alter type public.game_type add value if not exists 'mafia';

create table public.mafia_actions (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round smallint not null check (round between 1 and 50),
  phase text not null check (phase in ('night', 'day')),
  actor_id uuid not null references public.room_players (id) on delete cascade,
  -- null = no choice (night) or "skip" (day vote).
  target_id uuid references public.room_players (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (game_id, round, phase, actor_id)
);
create index mafia_actions_game on public.mafia_actions (game_id, round, phase);

-- No policies: players can't read or write choices (not even their own) directly.
alter table public.mafia_actions enable row level security;
revoke all on public.mafia_actions from anon, authenticated;
