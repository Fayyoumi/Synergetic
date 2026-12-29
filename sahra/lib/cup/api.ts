import { z } from "zod";
import { COUNTRIES, type Country, type CupStanding } from "@/lib/game/countryCup";

/** GET /api/cup: this week's country standings (per-country totals only) and the player's own country. */
export type CupView = {
  week: string;
  endsAt: string;
  myCountry: Country | null;
  /** When the player may change country again (ISO), if not yet. */
  lockedUntil: string | null;
  myXp: number;
  standings: CupStanding[];
  lastWinner: Country | null;
};
export const cupPatch = z.object({ country: z.enum(COUNTRIES) }).strict();
export type CupResponse = { ok: true; cup: CupView } | { ok: false; error: "unconfigured" | "unauthenticated" | "bad_request" | "locked" | "server_error" };
