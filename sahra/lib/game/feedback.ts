/** After-the-night feedback (pilot go/no-go): three faces and an optional line. */
export const RATINGS = ["great", "ok", "meh"] as const;
export type Rating = (typeof RATINGS)[number];
export const FEEDBACK_COMMENT_MAX = 280;

export type FeedbackSummary = { count: number; great: number; ok: number; meh: number; greatRate: number | null };

/** Counts per face, and the share of "great" (percent, one decimal; null with no ratings). */
export function summarizeFeedback(rows: { rating: Rating }[]): FeedbackSummary {
  const s = { count: rows.length, great: 0, ok: 0, meh: 0 };
  for (const r of rows) s[r.rating]++;
  return { ...s, greatRate: s.count ? Math.round((s.great / s.count) * 1000) / 10 : null };
}

/** A comment as stored: trimmed, at most the limit, null when empty. */
export function cleanComment(input: string | null | undefined): string | null {
  const t = (input ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, FEEDBACK_COMMENT_MAX) : null;
}
