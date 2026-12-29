import type { BluffState } from "./bluff";
import { bestLiar } from "./bluff";
import type { CharadesState } from "./charades";
import { charadesFinal } from "./charades";
import type { KnowMeState } from "./knowMe";
import type { MafiaState } from "./mafia";
import { mafiaFinal } from "./mafia";
import type { WhoState } from "./whoAmongUs";
import { pokerFace, type WhoWroteState } from "./whoWrote";

/**
 * Badges beyond the MVP set (Milestone 18). Pure. Each game's finish adds the badges a
 * player earned to their `scores.badges`; the profile shows the whole catalog, earned
 * ones bright and locked ones with how to earn them. Names and hints live in messages
 * `badges.*` and `badgeHints.*`. Badges never change points.
 */

import { BADGE_IDS, type BadgeId } from "./badgeCatalog";

export { BADGE_CATALOG, BADGE_IDS, isBadgeId, type BadgeGroup, type BadgeId } from "./badgeCatalog";

type PerSeat = Record<string, BadgeId[]>;
const add = (out: PerSeat, seat: string, badge: BadgeId) => {
  const list = (out[seat] ??= []);
  if (!list.includes(badge)) list.push(badge);
};

/** Team trivia: the best individual score of the game (ties share it), if anyone scored. */
export function teamTriviaBadges(standings: readonly { seatId: string; points: number }[]): PerSeat {
  const out: PerSeat = {};
  const top = Math.max(0, ...standings.map((s) => s.points));
  if (top > 0 && standings.length >= 2) for (const s of standings) if (s.points === top) add(out, s.seatId, "team_mvp");
  return out;
}

/** Charades: everyone on the winning team (no badge on a draw). */
export function charadesBadges(state: CharadesState): PerSeat {
  const out: PerSeat = {};
  const { winner, players } = charadesFinal(state);
  if (winner) for (const p of players) if (p.team === winner) add(out, p.seatId, "charades_winner");
  return out;
}

/** Who among us: anyone who got a title tonight. */
export function whoBadges(state: Pick<WhoState, "titles" | "players">): PerSeat {
  const out: PerSeat = {};
  for (const t of state.titles) if (state.players.includes(t.seatId)) add(out, t.seatId, "title_holder");
  return out;
}

/** Do you know me: right about every hot seat they guessed (at least 2 real rounds). */
export function knowMeBadges(state: Pick<KnowMeState, "results" | "players">): PerSeat {
  const out: PerSeat = {};
  for (const seat of state.players) {
    const rounds = state.results.filter((r) => r.answer !== null && r.hotSeat !== seat);
    const guessed = rounds.filter((r) => seat in r.guesses);
    if (guessed.length >= 2 && guessed.length === rounds.length && guessed.every((r) => r.correct.includes(seat))) add(out, seat, "mind_reader");
  }
  return out;
}

/** True or made up: the best faker of the game, and anyone who found the truth every round (3+ rounds). */
export function bluffBadges(state: BluffState): PerSeat {
  const out: PerSeat = {};
  const liar = bestLiar(state);
  if (liar) add(out, liar.seatId, "best_faker");
  if (state.results.length >= 3) for (const seat of state.players) if (state.results.every((r) => r.truthPickers.includes(seat))) add(out, seat, "truth_seeker");
  return out;
}

/** Who wrote it: the author who fooled the most guessers. */
export function whoWroteBadges(state: Pick<WhoWroteState, "results" | "players">): PerSeat {
  const out: PerSeat = {};
  const best = pokerFace(state);
  if (best) add(out, best.seatId, "poker_face");
  return out;
}

/** Mafia: villagers still alive when the village wins; every Mafia player when the Mafia wins. */
export function mafiaBadges(state: MafiaState): PerSeat {
  const out: PerSeat = {};
  if (!state.winner) return out;
  for (const p of mafiaFinal(state)) {
    if (state.winner === "village" && p.team === "village" && p.alive) add(out, p.seatId, "mafia_survivor");
    if (state.winner === "mafia" && p.team === "mafia") add(out, p.seatId, "mafia_boss");
  }
  return out;
}

/** Solo extras on top of the trivia badges: all items of a list, a thermos that saved the streak. */
export function soloExtraBadges(input: { allFound?: boolean; freezesUsed: number }): BadgeId[] {
  const out: BadgeId[] = [];
  if (input.allFound) out.push("list_master");
  if (input.freezesUsed > 0) out.push("streak_saver");
  return out;
}

/** Map quiz: first game, every region right, a thermos that saved the streak. */
export function mapQuizBadges(input: { allRight: boolean; isFirstGame: boolean; freezesUsed: number }): BadgeId[] {
  const out: BadgeId[] = input.isFirstGame ? ["first_round"] : [];
  if (input.allRight) out.push("map_master");
  return [...out, ...soloExtraBadges({ freezesUsed: input.freezesUsed })];
}

/** Orders badges as in the catalog and drops duplicates and unknown ids. */
export function sortBadges(ids: Iterable<string>): BadgeId[] {
  const set = new Set(ids);
  return BADGE_IDS.filter((id) => set.has(id));
}
