-- "Name them all" (Milestone 17): solo timed lists. A list holds its accepted items, so
-- like questions it is never readable by clients (the server checks every guess).
-- The game runs on the solo machinery (games.progress, solo_commit, solo_finish).
alter type public.game_type add value if not exists 'name_all';

create table public.name_lists (
  id text primary key check (id ~ '^list-[0-9]{4}$'),
  lang text not null check (lang in ('ar', 'en')),
  title text not null check (char_length(title) between 1 and 80),
  seconds smallint not null default 60 check (seconds between 30 and 180),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 3 and 30),
  source_url text check (source_url ~ '^https?://'),
  status public.content_status not null default 'draft',
  constraint name_lists_approved_needs_source check (status <> 'approved' or source_url is not null)
);
alter table public.name_lists enable row level security;
revoke all on public.name_lists from anon, authenticated;
