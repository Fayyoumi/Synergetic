import { NextResponse } from "next/server";
import { triviaStats } from "@/lib/game/triviaStats";
import { serverContext } from "@/lib/server/auth";

/** My trivia stats (solo and team trivia), from my latest 2,000 answers. Categories only, never question text. */
export async function GET() {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const { data, error } = await ctx.service
    .from("answers")
    .select("correct, time_left, questions(category)")
    .eq("profile_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  const rows = (data ?? []) as unknown as { correct: boolean; time_left: number; questions: { category: string } | null }[];
  const stats = triviaStats(rows.filter((r) => r.questions).map((r) => ({ correct: r.correct, timeLeft: r.time_left, category: r.questions!.category })));
  return NextResponse.json({ ok: true, stats });
}
