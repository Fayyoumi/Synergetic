import { NextResponse } from "next/server";
import { z } from "zod";
import { serverContext } from "@/lib/server/auth";
import { ShopService } from "@/lib/server/shop";

/** One of the player's own orders (for the checkout page). */
export async function GET(_request: Request, { params }: RouteContext<"/api/shop/orders/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const order = await new ShopService(ctx.service, ctx.userId, true).getOrder(id);
  if (!order) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true, order });
}
