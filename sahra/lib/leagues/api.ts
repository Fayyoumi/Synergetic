import type { LeagueAccess, Zone } from "@/lib/game/leagues";

export type LeagueRow = {
  rank: number;
  name: string;
  color: string;
  frame: string | null;
  xp: number;
  zone: Zone;
  me: boolean;
};

/** GET /api/leagues. Other players appear by display name and colour only. */
export type LeagueView = {
  access: LeagueAccess;
  /** 1 = Bronze … 5 = Legend. */
  tier: number;
  /** The Friday that starts this week (Amman), and when it ends (ISO). */
  week: string;
  endsAt: string;
  /** In a group this week (needs some XP this week). */
  joined: boolean;
  myXp: number;
  myRank: number | null;
  zones: { up: number; down: number };
  standings: LeagueRow[];
  /** Last week's result, shown until the next Friday. */
  lastWeek: { result: "up" | "down" | "stay"; rank: number; tier: number } | null;
};
