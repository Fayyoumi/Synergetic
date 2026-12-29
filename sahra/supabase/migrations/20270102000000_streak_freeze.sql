-- Milestone 15: streak freezes ("الترمس"). A freeze covers one missed day of the daily
-- play streak. Bought with tokens at a fixed price, held at most 2, used automatically
-- by solo_finish when the player comes back. Players can't write any of it.

alter table public.wallets
  add column streak_freezes integer not null default 0 check (streak_freezes between 0 and 2);

-- Buys one freeze: 'ok', 'full' (already holding p_max) or 'poor'. Locks the wallet row.
create function public.shop_buy_freeze(p_profile uuid, p_price integer, p_max integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  w record;
begin
  if p_price is null or p_price <= 0 then
    raise exception 'shop_buy_freeze: price must be positive';
  end if;
  insert into wallets (profile_id) values (p_profile) on conflict do nothing;
  select tokens, streak_freezes into w from wallets where profile_id = p_profile for update;
  if w.streak_freezes >= p_max then
    return 'full';
  end if;
  if w.tokens < p_price then
    return 'poor';
  end if;
  update wallets set tokens = tokens - p_price, streak_freezes = streak_freezes + 1, updated_at = now()
   where profile_id = p_profile;
  insert into wallet_ledger (profile_id, delta, reason, ref)
  values (p_profile, -p_price, 'purchase', 'streak_freeze:' || gen_random_uuid()::text);
  return 'ok';
end;
$$;

-- solo_finish now also takes the freezes used to keep the streak. They are taken from the
-- wallet in the same transaction; if the wallet no longer has them (a race), the streak resets.
drop function public.solo_finish(uuid, integer, jsonb, integer, integer, text[], integer, integer, date);
create function public.solo_finish(
  p_game uuid,
  p_version integer,
  p_progress jsonb,
  p_points integer,
  p_xp integer,
  p_badges text[],
  p_current_streak integer,
  p_longest_streak integer,
  p_played_on date,
  p_freezes_used integer default 0
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_profile uuid;
  v_current integer := p_current_streak;
begin
  update public.games
    set progress = p_progress, version = version + 1, ended_at = now()
    where id = p_game and version = p_version and ended_at is null
    returning profile_id into v_profile;
  if not found then
    return false;
  end if;

  if coalesce(p_freezes_used, 0) > 0 then
    update public.wallets
       set streak_freezes = streak_freezes - p_freezes_used, updated_at = now()
     where profile_id = v_profile and streak_freezes >= p_freezes_used;
    if not found then
      v_current := 1;
    end if;
  end if;

  insert into public.scores (game_id, profile_id, points, xp, badges)
  values (p_game, v_profile, p_points, p_xp, p_badges);

  update public.profiles
    set total_xp = total_xp + p_xp,
        current_streak = v_current,
        longest_streak = greatest(longest_streak, case when v_current = p_current_streak then p_longest_streak else v_current end),
        last_played_on = p_played_on
    where id = v_profile;
  return true;
end;
$$;

revoke all on function public.shop_buy_freeze(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.solo_finish(uuid, integer, jsonb, integer, integer, text[], integer, integer, date, integer)
  from public, anon, authenticated;
grant execute on function public.shop_buy_freeze(uuid, integer, integer) to service_role;
grant execute on function public.solo_finish(uuid, integer, jsonb, integer, integer, text[], integer, integer, date, integer)
  to service_role;
