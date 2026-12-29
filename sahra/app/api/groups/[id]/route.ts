import { NextResponse } from "next/server";
import { z } from "zod";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

/** One group, for its members: members, invite link, next gathering, titles. */
export async function GET(_request: Request, { params }: RouteContext<"/api/groups/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    const group = await new GroupService(ctx.service, ctx.userId).detail(id);
    if (!group) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true, group });
  } catch (e) {
    console.error("group", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
