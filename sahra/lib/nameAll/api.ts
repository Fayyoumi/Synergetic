import { z } from "zod";

export const nameAllRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), again: z.boolean().optional(), locale: z.enum(["ar", "en"]).optional() }),
  z.object({ action: z.literal("state"), gameId: z.uuid() }),
  z.object({ action: z.literal("guess"), gameId: z.uuid(), text: z.string().min(1).max(80) }),
  /** The timer ran out on the phone: finish now (the server checks the time). */
  z.object({ action: z.literal("finish"), gameId: z.uuid() }),
]);
export type NameAllRequest = z.infer<typeof nameAllRequest>;

export type NameAllSummary = {
  points: number;
  found: number;
  total: number;
  allFound: boolean;
  xp: number;
  badges: string[];
  /** The items the player didn't find (shown at the end). */
  missed: string[];
  dayStreak: number;
  freezesUsed: number;
};

/** What the phone sees. Item names appear only once found, or at the end. */
export type NameAllView = {
  gameId: string;
  phase: "playing" | "finished";
  title: string;
  total: number;
  seconds: number;
  startedAt: number;
  serverNow: number;
  maxPoints: number;
  found: string[];
  summary: NameAllSummary | null;
};

export type NameAllErrorCode = "unconfigured" | "unauthenticated" | "bad_request" | "not_found" | "no_lists" | "too_early" | "server_error";
export type NameAllResponse =
  | { ok: true; game: NameAllView; match?: "found" | "already" | "miss" | "late" }
  | { ok: false; error: NameAllErrorCode };
