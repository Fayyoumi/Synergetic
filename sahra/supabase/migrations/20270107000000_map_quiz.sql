-- Map quiz (Milestone 21): tap the named region on a flat map. Maps are content built from
-- public-domain data, draft until a human approves them (with a source). Served only
-- through the server (no client access), like the other content.
alter type public.game_type add value if not exists 'map_quiz';

create table public.map_sets (
  id text primary key check (id ~ '^map-[0-9]{4}$'),
  lang text not null check (lang in ('ar', 'en')),
  title text not null,
  title_en text not null,
  width integer not null check (width between 100 and 2000),
  height integer not null check (height between 100 and 2000),
  regions jsonb not null check (jsonb_typeof(regions) = 'array' and jsonb_array_length(regions) between 4 and 60),
  source_url text check (source_url ~ '^https?://'),
  status public.content_status not null default 'draft',
  constraint map_approved_needs_source check (status <> 'approved' or source_url is not null)
);
alter table public.map_sets enable row level security;
revoke all on public.map_sets from anon, authenticated;
