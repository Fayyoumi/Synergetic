import { NextResponse } from "next/server";
import { z } from "zod";
import { promptAnswerRequest } from "@/lib/rooms/game";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

const localeOf = (request: Request) => (new URL(request.url).searchParams.get("locale") === "en" ? "en" : "ar");

async function context(id: string) {
  if (!z.uuid().safeParse(id).success) return { error: NextResponse.json({ ok: false, error: "not_found" }, { status: 404 }) };
  const ctx = await serverContext();
  if (!ctx.ok) return { error: NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status }) };
  return { svc: new GroupService(ctx.service, ctx.userId) };
}

/** The secret prompts a member can answer ahead of the group's next night, with their progress. */
export async function GET(request: Request, { params }: RouteContext<"/api/groups/[id]/prompts">) {
  const { id } = await params;
  const c = await context(id);
  if ("error" in c) return c.error;
  try {
    const prompts = await c.svc.earlyPrompts(id, localeOf(request));
    if (!prompts) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true, prompts });
  } catch (e) {
    console.error("group prompts", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}

/** Answer (or skip) one prompt ahead of the night: filtered, private, deleted after 30 days if unused. */
export async function POST(request: Request, { params }: RouteContext<"/api/groups/[id]/prompts">) {
  const { id } = await params;
  const parsed = promptAnswerRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const c = await context(id);
  if ("error" in c) return c.error;
  try {
    const r = await c.svc.answerEarly(id, localeOf(request), parsed.data);
    return NextResponse.json(r, { status: r.ok ? 200 : r.error === "not_found" ? 404 : 400 });
  } catch (e) {
    console.error("group prompts", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
