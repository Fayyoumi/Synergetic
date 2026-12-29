import { NextResponse } from "next/server";
import { nameAllRequest, type NameAllResponse } from "@/lib/nameAll/api";
import { serverContext } from "@/lib/server/auth";
import { NameAllService } from "@/lib/server/nameAll";

const STATUS = { not_found: 404, no_lists: 404, too_early: 409, bad_request: 400 } as const;

/** "Name them all": start, state, guess, finish. The server checks every guess and the timer. */
export async function POST(request: Request) {
  const receivedAt = Date.now();
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json<NameAllResponse>({ ok: false, error: ctx.error }, { status: ctx.status });
  const parsed = nameAllRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json<NameAllResponse>({ ok: false, error: "bad_request" }, { status: 400 });
  try {
    const result = await new NameAllService(ctx.service, ctx.userId, Date.now, receivedAt).handle(parsed.data);
    return NextResponse.json<NameAllResponse>(result, { status: result.ok ? 200 : (STATUS[result.error as keyof typeof STATUS] ?? 409) });
  } catch (e) {
    console.error("name-all api", e);
    return NextResponse.json<NameAllResponse>({ ok: false, error: "server_error" }, { status: 500 });
  }
}
