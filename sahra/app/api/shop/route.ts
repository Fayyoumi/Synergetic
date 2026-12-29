import { NextResponse } from "next/server";
import { shopCommand, type ShopErrorCode } from "@/lib/shop/api";
import { serverContext } from "@/lib/server/auth";
import { ShopService } from "@/lib/server/shop";
import { getServerSupabase } from "@/lib/supabase/server";

const STATUS: Partial<Record<ShopErrorCode, number>> = {
  unknown_item: 404,
  not_found: 404,
  owned: 409,
  full: 409,
  poor: 402,
  not_owned: 403,
  wrong_slot: 400,
  payments_off: 503,
  needs_account: 403,
  needs_birth_year: 403,
  minor: 403,
};

async function service() {
  const ctx = await serverContext();
  if (!ctx.ok) return { error: NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status }) };
  const user = await getServerSupabase();
  const { data } = await user!.auth.getUser();
  return { shop: new ShopService(ctx.service, ctx.userId, data.user?.is_anonymous ?? true) };
}

/** The player's wallet, items and what they may buy (credits new free-token rewards first). */
export async function GET() {
  const s = await service();
  if (s.error) return s.error;
  try {
    return NextResponse.json({ ok: true, shop: await s.shop.visit() });
  } catch (e) {
    console.error("shop", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}

/** buy (tokens), equip, order (a token pack, real money) and the test provider's pay/cancel. */
export async function POST(request: Request) {
  const parsed = shopCommand.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const s = await service();
  if (s.error) return s.error;
  const cmd = parsed.data;
  try {
    if (cmd.action === "order") {
      const r = await s.shop.order(cmd.pack, cmd.locale);
      if (!r.ok) return NextResponse.json(r, { status: STATUS[r.error] ?? 409 });
      return NextResponse.json({ ok: true, shop: r.value.shop, checkoutUrl: r.value.url });
    }
    const r =
      cmd.action === "buy"
        ? await s.shop.buy(cmd.item)
        : cmd.action === "buy_freeze"
          ? await s.shop.buyFreeze()
          : cmd.action === "equip" ? await s.shop.equip(cmd.slot, cmd.item) : await s.shop.testPay(cmd.order, cmd.outcome);
    if (!r.ok) return NextResponse.json(r, { status: STATUS[r.error] ?? 409 });
    return NextResponse.json({ ok: true, shop: r.value });
  } catch (e) {
    console.error("shop", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
