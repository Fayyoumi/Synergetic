import { NextResponse } from "next/server";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

/** What an invite link leads to: the group's name and size (no members' names). */
export async function GET(_request: Request, { params }: RouteContext<"/api/groups/invite/[token]">) {
  const { token } = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    const invite = await new GroupService(ctx.service, ctx.userId).invite(token);
    if (!invite) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true, invite });
  } catch (e) {
    console.error("group invite", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
