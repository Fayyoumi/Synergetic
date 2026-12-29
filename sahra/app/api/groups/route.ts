import { NextResponse } from "next/server";
import { groupAction } from "@/lib/groups/api";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

/** The player's groups. */
export async function GET() {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    return NextResponse.json({ ok: true, groups: await new GroupService(ctx.service, ctx.userId).list() });
  } catch (e) {
    console.error("groups", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}

/** Create, rename, schedule, remove a member, leave, delete, join by invite or from a room. */
export async function POST(request: Request) {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const parsed = groupAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  try {
    const svc = new GroupService(ctx.service, ctx.userId);
    const r = await svc.act(parsed.data);
    if (!r.ok) {
      const status = r.error === "not_found" ? 404 : r.error === "not_owner" ? 403 : 409;
      return NextResponse.json(r, { status: r.error === "bad_request" || r.error === "bad_name" ? 400 : status });
    }
    return NextResponse.json({ ok: true, groupId: r.value, groups: await svc.list() });
  } catch (e) {
    console.error("groups", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
