-- Milestone 10: emotes (stickers players send during a night).
-- Sent through the server only (POST /api/rooms/[code]/emote), broadcast on room:CODE.

-- The host can switch stickers off for the room.
alter table public.rooms add column emotes_enabled boolean not null default true;
grant select (emotes_enabled) on public.rooms to authenticated;

-- Per-seat rate limit: the time of that seat's last sticker.
alter table public.room_players add column last_emote_at timestamptz;

-- Atomically claims the right to send a sticker: true if the seat is still seated and
-- its last sticker was at least p_gap_ms ago (then records now), false otherwise.
-- One UPDATE, so two quick taps can't both get through.
create function public.emote_claim(p_seat uuid, p_gap_ms integer) returns boolean
language sql volatile security definer set search_path = '' as $$
  with claimed as (
    update public.room_players
       set last_emote_at = now()
     where id = p_seat
       and removed_at is null
       and (last_emote_at is null or last_emote_at <= now() - make_interval(secs => p_gap_ms / 1000.0))
    returning 1
  )
  select exists (select 1 from claimed);
$$;
revoke execute on function public.emote_claim(uuid, integer) from public, anon, authenticated;
grant execute on function public.emote_claim(uuid, integer) to service_role;
