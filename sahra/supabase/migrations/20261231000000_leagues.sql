-- Weekly leagues (Phase 2, Milestone 13). Bronze(1) → Silver → Gold → Diamond → Legend(5).
-- Weeks run Friday → Thursday, Amman time. League points = XP earned that week (from `scores`,
-- so solo and room games both count and nothing is stored twice). Players join this week's
-- group the first time they earn XP; groups hold up to 30. Every Friday the finished week is
-- resolved: the top go up, the bottom go down (lib/game/leagues.ts zoneSizes). 18+ only.
-- Clients read nothing here directly; the server serves standings (names + XP) to group members.

create table public.league_players (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  tier smallint not null default 1 check (tier between 1 and 5),
  updated_at timestamptz not null default now()
);

create table public.league_groups (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  tier smallint not null check (tier between 1 and 5),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create index league_groups_week on public.league_groups (week_start, tier);
create index league_groups_open on public.league_groups (week_start) where resolved_at is null;

create table public.league_members (
  group_id uuid not null references public.league_groups (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  joined_at timestamptz not null default clock_timestamp(),
  final_rank smallint,
  final_xp integer,
  result text check (result in ('up', 'down', 'stay')),
  primary key (group_id, profile_id),
  unique (profile_id, week_start)
);

alter table public.league_players enable row level security;
alter table public.league_groups enable row level security;
alter table public.league_members enable row level security;
revoke all on public.league_players, public.league_groups, public.league_members from anon, authenticated;

-- The Friday (Amman) that starts the week containing p_at.
create function public.league_week(p_at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select d - ((extract(isodow from d)::int - 5 + 7) % 7)
  from (select (p_at at time zone 'Asia/Amman')::date as d) x;
$$;

-- When a week starts, as an instant.
create function public.league_week_start_at(p_week date) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_week::timestamp at time zone 'Asia/Amman');
$$;

-- A player's XP in one week.
create function public.league_week_xp(p_profile uuid, p_week date) returns integer
language sql stable set search_path = '' as $$
  select coalesce(sum(xp), 0)::integer from public.scores
  where profile_id = p_profile
    and created_at >= public.league_week_start_at(p_week)
    and created_at < public.league_week_start_at(p_week + 7);
$$;

-- Same rule as lib/game/leagues.ts leagueAccess: a birth year more than 18 years ago.
create function public.league_eligible(p_profile uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
    (select birth_year is not null
        and extract(year from now() at time zone 'Asia/Amman')::int - birth_year > 18
     from public.profiles where id = p_profile),
    false);
$$;

-- Resolve every finished week that isn't yet (idempotent, oldest first). Returns groups resolved.
create function public.league_resolve() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  g record;
  n integer;
  v_up integer;
  v_down integer;
  done integer := 0;
  this_week date := public.league_week(now());
begin
  for g in
    select id, week_start, tier from public.league_groups
    where resolved_at is null and week_start < this_week
    order by week_start, created_at
    for update skip locked
  loop
    select count(*) into n from public.league_members where group_id = g.id;
    v_up := least(5, ceil(n / 3.0)::integer);
    v_down := least(5, floor(n / 3.0)::integer);
    with ranked as (
      select m.profile_id,
             public.league_week_xp(m.profile_id, g.week_start) as xp,
             row_number() over (order by public.league_week_xp(m.profile_id, g.week_start) desc, m.joined_at, m.profile_id) as rk
      from public.league_members m where m.group_id = g.id
    )
    update public.league_members m
       set final_rank = r.rk,
           final_xp = r.xp,
           result = case
             when r.rk <= v_up and g.tier < 5 then 'up'
             when r.rk > n - v_down and r.rk > v_up and g.tier > 1 then 'down'
             else 'stay' end
      from ranked r
     where m.group_id = g.id and m.profile_id = r.profile_id;

    -- Set the new tier from the group's tier (not +1 on whatever it is now), so a re-run can't double-move.
    update public.league_players p
       set tier = g.tier + case m.result when 'up' then 1 when 'down' then -1 else 0 end,
           updated_at = now()
      from public.league_members m
     where m.group_id = g.id and m.profile_id = p.profile_id;

    update public.league_groups set resolved_at = now() where id = g.id;
    done := done + 1;
  end loop;
  return done;
end;
$$;

-- Put a player in this week's group for their tier (if they're 18+ and earned XP this week).
-- Returns the group id, or null. Safe to call repeatedly and concurrently.
create function public.league_enter(p_profile uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_week date := public.league_week(now());
  v_group uuid;
  v_tier smallint;
begin
  select group_id into v_group from public.league_members where profile_id = p_profile and week_start = v_week;
  if v_group is not null then return v_group; end if;
  if not public.league_eligible(p_profile) then return null; end if;
  if public.league_week_xp(p_profile, v_week) <= 0 then return null; end if;

  -- Last week's promotions first, so the player starts in the right tier.
  if exists (select 1 from public.league_groups where resolved_at is null and week_start < v_week) then
    perform public.league_resolve();
  end if;

  insert into public.league_players (profile_id) values (p_profile) on conflict do nothing;
  select tier into v_tier from public.league_players where profile_id = p_profile;

  -- One player at a time per (week, tier), so groups never pass 30.
  perform pg_advisory_xact_lock(hashtext('league:' || v_week::text || ':' || v_tier::text));
  select group_id into v_group from public.league_members where profile_id = p_profile and week_start = v_week;
  if v_group is not null then return v_group; end if;

  select g.id into v_group
    from public.league_groups g
   where g.week_start = v_week and g.tier = v_tier
     and (select count(*) from public.league_members m where m.group_id = g.id) < 30
   order by g.created_at
   limit 1;
  if v_group is null then
    insert into public.league_groups (week_start, tier) values (v_week, v_tier) returning id into v_group;
  end if;
  insert into public.league_members (group_id, profile_id, week_start) values (v_group, p_profile, v_week);
  return v_group;
end;
$$;

-- Standings of one group: names, colours and week XP (served by the server to members only).
create function public.league_standings(p_group uuid)
returns table (profile_id uuid, display_name text, avatar_color text, xp integer, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.profile_id, p.display_name, p.avatar_color, public.league_week_xp(m.profile_id, g.week_start), m.joined_at
  from public.league_members m
  join public.league_groups g on g.id = m.group_id
  join public.profiles p on p.id = m.profile_id
  where m.group_id = p_group;
$$;

-- Joining happens as XP is earned: every scored game (solo or room) enters the player.
create function public.league_on_score() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.profile_id is not null and new.xp > 0 then
    perform public.league_enter(new.profile_id);
  end if;
  return null;
end;
$$;
create trigger scores_league after insert on public.scores for each row execute function public.league_on_score();

revoke all on function public.league_resolve(), public.league_enter(uuid), public.league_standings(uuid),
  public.league_on_score(), public.league_week_xp(uuid, date), public.league_eligible(uuid) from public, anon, authenticated;
grant execute on function public.league_resolve(), public.league_enter(uuid), public.league_standings(uuid) to service_role;

-- Fridays (and any night after a missed run): resolve finished weeks.
create or replace function public.nightly_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return jsonb_build_object(
    'prompt_answers_deleted', public.purge_expired_prompt_answers(),
    'questions_recalibrated', public.recalibrate_question_difficulty(),
    'rooms_expired', public.expire_rooms(),
    'leagues_resolved', public.league_resolve()
  );
end;
$$;
revoke all on function public.nightly_maintenance() from public, anon, authenticated;
