-- The host's phone remote (Milestone 32): one paired phone may run the game flow (start, next, lobby).
-- Neither column is readable by clients (rooms use column grants).
alter table public.rooms
  add column remote_profile_id uuid references public.profiles (id) on delete set null,
  add column remote_token text check (remote_token ~ '^[0-9a-f]{32}$');
