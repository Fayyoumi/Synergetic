import { z } from "zod";

export const mapQuizRequest = z.discriminatedUnion("action", [
  /** The approved maps to choose from. */
  z.object({ action: z.literal("maps"), locale: z.enum(["ar", "en"]).optional() }),
  z.object({ action: z.literal("start"), again: z.boolean().optional(), locale: z.enum(["ar", "en"]).optional(), mapId: z.string().regex(/^map-\d{4}$/).optional() }),
  z.object({ action: z.literal("state"), gameId: z.uuid() }),
  /** A tap on region `pick` (the index the phone drew it at), or null when the time ran out. */
  z.object({ action: z.literal("answer"), gameId: z.uuid(), index: z.number().int().min(0).max(59), pick: z.number().int().min(0).max(59).nullable() }),
  z.object({ action: z.literal("next"), gameId: z.uuid() }),
]);
export type MapQuizRequest = z.infer<typeof mapQuizRequest>;

export type MapQuizSummary = { points: number; correct: number; total: number; allRight: boolean; xp: number; badges: string[]; dayStreak: number; freezesUsed: number };

/** What the phone sees: shapes only (no ids or names), the name asked now, and the result of the last tap. */
export type MapQuizView = {
  gameId: string;
  phase: "question" | "reveal" | "finished";
  title: string;
  width: number;
  height: number;
  /** Small regions also have a round tap target at (tx, ty), radius tapR. */
  shapes: { path: string; cx: number; cy: number; small: boolean; tx?: number; ty?: number }[];
  tapR: number;
  mapId: string;
  index: number;
  total: number;
  seconds: number;
  startedAt: number;
  serverNow: number;
  /** The region to find now. */
  target: string | null;
  /** At the reveal: where it was, what was tapped, the points. */
  last: { target: number; picked: number | null; correct: boolean; points: number } | null;
  score: number;
  maxPoints: number;
  summary: MapQuizSummary | null;
};

export type MapQuizErrorCode = "unconfigured" | "unauthenticated" | "bad_request" | "not_found" | "no_maps" | "wrong_phase" | "server_error";
export type MapChoice = { id: string; title: string; regions: number };
export type MapQuizResponse = { ok: true; game: MapQuizView } | { ok: true; maps: MapChoice[] } | { ok: false; error: MapQuizErrorCode };
