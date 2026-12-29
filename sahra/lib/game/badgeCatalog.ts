/** The badge catalog (no game imports, so the profile page stays light). Names in messages `badges.*`, hints in `badgeHints.*`. */

export type BadgeGroup = "start" | "solo" | "group";
export const BADGE_CATALOG = [
  { id: "first_round", group: "start" },
  { id: "first_night", group: "start" },
  { id: "perfect_round", group: "solo" },
  { id: "streak_3", group: "solo" },
  { id: "streak_5", group: "solo" },
  { id: "streak_10", group: "solo" },
  { id: "golden_mind", group: "solo" },
  { id: "list_master", group: "solo" },
  { id: "map_master", group: "solo" },
  { id: "streak_saver", group: "solo" },
  { id: "team_mvp", group: "group" },
  { id: "charades_winner", group: "group" },
  { id: "title_holder", group: "group" },
  { id: "mind_reader", group: "group" },
  { id: "truth_seeker", group: "group" },
  { id: "best_faker", group: "group" },
  { id: "poker_face", group: "group" },
  { id: "mafia_survivor", group: "group" },
  { id: "mafia_boss", group: "group" },
] as const satisfies readonly { id: string; group: BadgeGroup }[];
export type BadgeId = (typeof BADGE_CATALOG)[number]["id"];
export const BADGE_IDS: readonly BadgeId[] = BADGE_CATALOG.map((b) => b.id);
export const isBadgeId = (id: string): id is BadgeId => (BADGE_IDS as readonly string[]).includes(id);
