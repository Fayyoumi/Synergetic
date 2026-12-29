-- The country cup (Milestone 20): players may pick their country; each league week the
-- countries are ranked by average XP per active player. Only per-country totals leave
-- the database (country_cup, service role only).
alter table public.profiles
  add column country text check (country in ('JO','PS','SA','AE','KW','QA','BH','OM','YE','IQ','SY','LB','EG','SD','LY','TN','DZ','MA','MR','SO','DJ','KM')),
  add column country_changed_at timestamptz;

grant update (country) on public.profiles to authenticated;

-- A country can be changed once every 30 days (the first pick is free), so nobody hops to the leader.
-- Clients can't write country_changed_at (column grants).
create function public.profiles_country_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.country is distinct from old.country then
    if old.country is not null and old.country_changed_at is not null and old.country_changed_at > now() - interval '30 days' then
      raise exception 'country_locked' using errcode = 'P0001';
    end if;
    new.country_changed_at := now();
  end if;
  return new;
end;
$$;
create trigger profiles_country_guard before update on public.profiles
  for each row execute function public.profiles_country_guard();

-- Per country: active players (XP > 0 that week) and their XP.
create function public.country_cup(p_week date) returns table (country text, players integer, xp integer)
language sql stable security definer set search_path = '' as $$
  select p.country, count(*)::integer, sum(w.xp)::integer
  from (
    select s.profile_id, sum(s.xp) as xp from public.scores s
    where s.created_at >= public.league_week_start_at(p_week)
      and s.created_at < public.league_week_start_at(p_week + 7)
      and s.profile_id is not null
    group by s.profile_id
    having sum(s.xp) > 0
  ) w
  join public.profiles p on p.id = w.profile_id
  where p.country is not null
  group by p.country;
$$;
revoke all on function public.country_cup(date) from public, anon, authenticated;
revoke all on function public.profiles_country_guard() from public, anon, authenticated;
grant execute on function public.country_cup(date), public.league_week_xp(uuid, date) to service_role;
