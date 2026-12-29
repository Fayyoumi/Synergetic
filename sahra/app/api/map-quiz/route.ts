import { NextResponse } from "next/server";
import { mapQuizRequest, type MapQuizResponse } from "@/lib/mapQuiz/api";
import { serverContext } from "@/lib/server/auth";
import { MapQuizService } from "@/lib/server/mapQuiz";

const STATUS = { not_found: 404, no_maps: 404, bad_request: 400, wrong_phase: 409 } as const;

/** Map quiz: start, state, answer (timed on arrival), next. */
export async function POST(request: Request) {
  const receivedAt = Date.now();
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json<MapQuizResponse>({ ok: false, error: ctx.error }, { status: ctx.status });
  const parsed = mapQuizRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json<MapQuizResponse>({ ok: false, error: "bad_request" }, { status: 400 });
  try {
    const result = await new MapQuizService(ctx.service, ctx.userId, Date.now, receivedAt).handle(parsed.data);
    return NextResponse.json<MapQuizResponse>(result, { status: result.ok ? 200 : (STATUS[result.error as keyof typeof STATUS] ?? 409) });
  } catch (e) {
    console.error("map-quiz api", e);
    return NextResponse.json<MapQuizResponse>({ ok: false, error: "server_error" }, { status: 500 });
  }
}
