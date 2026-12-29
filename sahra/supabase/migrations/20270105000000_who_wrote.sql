-- "Who wrote it?" (Milestone 19): everyone answers an approved secret prompt live, then
-- guesses who wrote each answer. Answers and guesses are server-only and are deleted
-- when the game ends (only scores remain).
alter type public.game_type add value if not exists 'who_wrote';

-- One answer per player per prompt (set), already through the text filter.
create table public.who_wrote_entries (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round smallint not null check (round between 0 and 9),
  seat_id uuid not null references public.room_players (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (game_id, round, seat_id)
);
alter table public.who_wrote_entries enable row level security;
revoke all on public.who_wrote_entries from anon, authenticated;

-- One guess per player per card (stage). The author's own "keep" has target = their seat.
create table public.who_wrote_guesses (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  stage smallint not null check (stage between 1 and 99),
  seat_id uuid not null references public.room_players (id) on delete cascade,
  target uuid not null references public.room_players (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (game_id, stage, seat_id)
);
alter table public.who_wrote_guesses enable row level security;
revoke all on public.who_wrote_guesses from anon, authenticated;

alter table public.rooms drop constraint if exists rooms_game_check;
alter table public.rooms add constraint rooms_game_check check (game in ('trivia_team', 'charades', 'who_among_us', 'mafia', 'know_me', 'bluff', 'who_wrote'));
