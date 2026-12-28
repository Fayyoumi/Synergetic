-- "Do you know me?" (Milestone 14): one player is in the hot seat and secretly answers a
-- question about themselves; everyone else guesses. Questions are content (draft until a
-- human approves). Picks are server-only rows, one per player per round.
alter type public.game_type add value if not exists 'know_me';

create table public.knowme_questions (
  id text primary key check (id ~ '^knowme-[0-9]{4}$'),
  lang text not null check (lang in ('ar', 'en')),
  text text not null,
  options text[] not null check (array_length(options, 1) between 2 and 4),
  mood_min public.mood not null default 'family',
  status public.content_status not null default 'draft'
);
alter table public.knowme_questions enable row level security;
-- Not secret (there's no right answer), but served only through the server: no client access.
revoke all on public.knowme_questions from anon, authenticated;

create table public.knowme_picks (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round smallint not null check (round between 0 and 49),
  seat_id uuid not null references public.room_players (id) on delete cascade,
  choice smallint not null check (choice between 0 and 3),
  created_at timestamptz not null default now(),
  unique (game_id, round, seat_id)
);
create index knowme_picks_round on public.knowme_picks (game_id, round);
alter table public.knowme_picks enable row level security;
revoke all on public.knowme_picks from anon, authenticated;

-- Rooms can now be set to the new game.
alter table public.rooms drop constraint if exists rooms_game_check;
alter table public.rooms add constraint rooms_game_check check (game in ('trivia_team', 'charades', 'who_among_us', 'mafia', 'know_me'));
