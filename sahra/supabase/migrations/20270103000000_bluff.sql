-- "True or made up?" (Milestone 16): a true fact with a blank; everyone writes a fake answer,
-- then picks the real one among the fakes. Facts are content (draft until a human approves
-- them with a source). The answer never reaches a client before the reveal: facts, fake
-- answers and picks are server-only tables.
alter type public.game_type add value if not exists 'bluff';

create table public.bluff_facts (
  id text primary key check (id ~ '^bluff-[0-9]{4}$'),
  lang text not null check (lang in ('ar', 'en')),
  text text not null check (position('____' in text) > 0),
  answer text not null check (char_length(answer) between 1 and 40),
  decoys text[] not null check (array_length(decoys, 1) between 2 and 3),
  mood_min public.mood not null default 'family',
  source_url text check (source_url ~ '^https?://'),
  status public.content_status not null default 'draft',
  constraint bluff_approved_needs_source check (status <> 'approved' or source_url is not null)
);
alter table public.bluff_facts enable row level security;
revoke all on public.bluff_facts from anon, authenticated;

-- One fake answer per player per round (already through the text filter; flagged ones are refused).
create table public.bluff_entries (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round smallint not null check (round between 0 and 49),
  seat_id uuid not null references public.room_players (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (game_id, round, seat_id)
);
create index bluff_entries_round on public.bluff_entries (game_id, round);
alter table public.bluff_entries enable row level security;
revoke all on public.bluff_entries from anon, authenticated;

-- One pick per player per round (an index into the round's shuffled options).
create table public.bluff_picks (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round smallint not null check (round between 0 and 49),
  seat_id uuid not null references public.room_players (id) on delete cascade,
  choice smallint not null check (choice between 0 and 15),
  created_at timestamptz not null default now(),
  unique (game_id, round, seat_id)
);
create index bluff_picks_round on public.bluff_picks (game_id, round);
alter table public.bluff_picks enable row level security;
revoke all on public.bluff_picks from anon, authenticated;

alter table public.rooms drop constraint if exists rooms_game_check;
alter table public.rooms add constraint rooms_game_check check (game in ('trivia_team', 'charades', 'who_among_us', 'mafia', 'know_me', 'bluff'));
