import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Rating } from "@/lib/game/feedback";
import { ammanLocalToIso } from "@/lib/game/groups";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type PilotFeedbackRow = { rating: Rating; comment: string | null; flagged: boolean; created_at: string; rooms: { code: string } | null };

/** The Amman-day range of a pilot request (default: the last 30 days), or null when invalid. */
export function pilotRange(url: URL): { from: string; to: string } | null {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(new Date());
  const to = url.searchParams.get("to") || today;
  const from = url.searchParams.get("from") || new Date(Date.parse(to) - 29 * 86_400_000).toISOString().slice(0, 10);
  if (!DAY.test(from) || !DAY.test(to) || from > to) return null;
  return { from, to };
}

export async function pilotMetrics(db: SupabaseClient, from: string, to: string) {
  const { data, error } = await db.rpc("pilot_metrics", { p_from: from, p_to: to });
  if (error) throw error;
  return data;
}

/** Feedback after the night for the same Amman days, newest first (no names). */
export async function pilotFeedback(db: SupabaseClient, from: string, to: string, limit = 2000): Promise<PilotFeedbackRow[]> {
  const start = ammanLocalToIso(`${from}T00:00`);
  const end = ammanLocalToIso(`${new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10)}T00:00`);
  const { data } = await db
    .from("night_feedback")
    .select("rating, comment, flagged, created_at, rooms(code)")
    .gte("created_at", start!)
    .lt("created_at", end!)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as PilotFeedbackRow[];
}
