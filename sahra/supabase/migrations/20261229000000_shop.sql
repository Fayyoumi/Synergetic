-- Milestone 11: the shop. Token wallet with a ledger, owned cosmetic items, and
-- real-money orders for token packs. Players can read their own rows only; every
-- write goes through the security-definer functions below, called by the server
-- (service role) after it has checked the catalog and the purchase rules.

create table public.wallets (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  tokens integer not null default 0 check (tokens >= 0),
  equipped_frame text check (char_length(equipped_frame) <= 40),
  equipped_outfit text check (char_length(equipped_outfit) <= 40),
  equipped_theme text check (char_length(equipped_theme) <= 40),
  updated_at timestamptz not null default now()
);

-- Every token movement. (profile, reason, ref) is unique, so a reward or an order
-- can never be credited twice, and an item can never be bought twice.
create table public.wallet_ledger (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('level', 'daily', 'streak', 'order', 'purchase', 'grant')),
  ref text not null check (char_length(ref) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (profile_id, reason, ref)
);
create index wallet_ledger_profile on public.wallet_ledger (profile_id, created_at desc);

create table public.owned_items (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 40),
  source text not null default 'tokens' check (source in ('tokens', 'grant')),
  acquired_at timestamptz not null default now(),
  primary key (profile_id, item_id)
);

-- Real-money orders. Kept for the accounts even after "delete my data" (the person
-- link is removed). Prices are fixed by the server catalog, in fils (1 JOD = 1000).
create table public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  pack_id text not null check (char_length(pack_id) <= 40),
  tokens integer not null check (tokens > 0),
  price_fils integer not null check (price_fils > 0),
  currency text not null default 'JOD' check (currency ~ '^[A-Z]{3}$'),
  provider text not null check (char_length(provider) <= 40),
  provider_ref text check (char_length(provider_ref) <= 200),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index shop_orders_profile on public.shop_orders (profile_id, created_at desc);

alter table public.wallets enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.owned_items enable row level security;
alter table public.shop_orders enable row level security;

create policy wallets_select_own on public.wallets for select to authenticated using (profile_id = auth.uid());
create policy wallet_ledger_select_own on public.wallet_ledger for select to authenticated using (profile_id = auth.uid());
create policy owned_items_select_own on public.owned_items for select to authenticated using (profile_id = auth.uid());
create policy shop_orders_select_own on public.shop_orders for select to authenticated using (profile_id = auth.uid());

revoke insert, update, delete, truncate on public.wallets, public.wallet_ledger, public.owned_items, public.shop_orders from anon, authenticated;
revoke all on public.wallets, public.wallet_ledger, public.owned_items, public.shop_orders from anon;

-- Adds tokens once per (reason, ref). Returns false if that was already credited.
create function public.wallet_grant(p_profile uuid, p_tokens integer, p_reason text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tokens is null or p_tokens <= 0 then
    raise exception 'wallet_grant: tokens must be positive';
  end if;
  if p_reason = 'purchase' then
    raise exception 'wallet_grant: purchases go through shop_buy';
  end if;
  insert into wallets (profile_id) values (p_profile) on conflict do nothing;
  insert into wallet_ledger (profile_id, delta, reason, ref)
  values (p_profile, p_tokens, p_reason, p_ref)
  on conflict (profile_id, reason, ref) do nothing;
  if not found then
    return false;
  end if;
  update wallets set tokens = tokens + p_tokens, updated_at = now() where profile_id = p_profile;
  return true;
end;
$$;

-- Grants a list of rewards [{reason, ref, tokens}]; returns the tokens newly added.
create function public.wallet_grant_many(p_profile uuid, p_rewards jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  total integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rewards, '[]'::jsonb)) loop
    if public.wallet_grant(p_profile, (r ->> 'tokens')::integer, r ->> 'reason', r ->> 'ref') then
      total := total + (r ->> 'tokens')::integer;
    end if;
  end loop;
  return total;
end;
$$;

-- Buys one item with tokens, atomically: 'ok', 'owned' or 'poor'.
-- The wallet row is locked, so two quick taps can't spend the same tokens twice.
create function public.shop_buy(p_profile uuid, p_item text, p_price integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  balance integer;
begin
  if p_price is null or p_price <= 0 then
    raise exception 'shop_buy: price must be positive';
  end if;
  insert into wallets (profile_id) values (p_profile) on conflict do nothing;
  select tokens into balance from wallets where profile_id = p_profile for update;
  if exists (select 1 from owned_items where profile_id = p_profile and item_id = p_item) then
    return 'owned';
  end if;
  if balance < p_price then
    return 'poor';
  end if;
  update wallets set tokens = tokens - p_price, updated_at = now() where profile_id = p_profile;
  insert into wallet_ledger (profile_id, delta, reason, ref) values (p_profile, -p_price, 'purchase', p_item);
  insert into owned_items (profile_id, item_id) values (p_profile, p_item);
  return 'ok';
end;
$$;

-- Wears an owned item in a slot (or takes the slot off with null).
create function public.shop_equip(p_profile uuid, p_slot text, p_item text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_slot not in ('frame', 'outfit', 'theme') then
    raise exception 'shop_equip: unknown slot %', p_slot;
  end if;
  if p_item is not null and not exists (select 1 from owned_items where profile_id = p_profile and item_id = p_item) then
    return false;
  end if;
  insert into wallets (profile_id) values (p_profile) on conflict do nothing;
  update wallets set
    equipped_frame = case when p_slot = 'frame' then p_item else equipped_frame end,
    equipped_outfit = case when p_slot = 'outfit' then p_item else equipped_outfit end,
    equipped_theme = case when p_slot = 'theme' then p_item else equipped_theme end,
    updated_at = now()
  where profile_id = p_profile;
  return true;
end;
$$;

-- Marks a pending order paid and credits its tokens, once. Returns false if the order
-- isn't pending (already paid, failed or cancelled), so a replayed payment does nothing.
create function public.shop_order_paid(p_order uuid, p_provider_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  who uuid;
  amount integer;
begin
  update shop_orders
     set status = 'paid', paid_at = now(), provider_ref = coalesce(p_provider_ref, provider_ref)
   where id = p_order and status = 'pending'
  returning profile_id, tokens into who, amount;
  if not found then
    return false;
  end if;
  if who is not null then
    perform public.wallet_grant(who, amount, 'order', p_order::text);
  end if;
  return true;
end;
$$;

revoke all on function public.wallet_grant(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.wallet_grant_many(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.shop_buy(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.shop_equip(uuid, text, text) from public, anon, authenticated;
revoke all on function public.shop_order_paid(uuid, text) from public, anon, authenticated;
grant execute on function public.wallet_grant(uuid, integer, text, text) to service_role;
grant execute on function public.wallet_grant_many(uuid, jsonb) to service_role;
grant execute on function public.shop_buy(uuid, text, integer) to service_role;
grant execute on function public.shop_equip(uuid, text, text) to service_role;
grant execute on function public.shop_order_paid(uuid, text) to service_role;
