/**
 * Mafia (مافيا): a social-deduction game for 5–12 players, narrated by Kassa on the TV.
 * Pure state machine (no React or Next imports): lobby → roles → night → morning → day →
 * verdict → night … → final.
 *
 * Roles (private: each player sees only their own; Mafia also see each other):
 * - المافيا (mafia): each night they choose one neighbour to take out of the game.
 * - المختار (mukhtar): each night protects one player (themselves allowed), never the
 *   same player two nights in a row.
 * - الحكيم (hakim): each night asks about one player and learns whether they're Mafia.
 * - الجار الفضولي (nosy): each night watches one player and learns whether they left
 *   their house (had a night role and used it).
 * - أم العريف (umm_arif): hears a rumour each morning: "one of these two is Mafia"
 *   (one Mafia, one not, in random order).
 * - أهل الحارة (villager): no night power.
 *
 * Fair play: at night every living player picks someone (villagers and أم العريف pick a
 * "hunch" that does nothing), so nobody can guess roles from who is tapping.
 *
 * Points (spec): survive a night +100, successful protect or catching a Mafia (الحكيم)
 * +150, voting for a Mafia in the day vote +100, village win +200, Mafia win +300.
 * XP = floor(points / 10).
 */

import type { Rng } from "./round";

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 12;
export const NIGHT_SECONDS = 45;
export const DAY_SECONDS = 150;

export const POINTS = { survive: 100, protect: 150, reveal: 150, vote: 100, villageWin: 200, mafiaWin: 300 } as const;

export type MafiaRole = "mafia" | "mukhtar" | "hakim" | "nosy" | "umm_arif" | "villager";
export const ROLES: readonly MafiaRole[] = ["mafia", "mukhtar", "hakim", "nosy", "umm_arif", "villager"];
/** Roles that leave the house at night when they act. */
const ACTIVE_ROLES = new Set<MafiaRole>(["mafia", "mukhtar", "hakim", "nosy"]);

export type MafiaPhase = "lobby" | "roles" | "night" | "morning" | "day" | "verdict" | "final";
export type Team = "village" | "mafia";
export const teamOf = (role: MafiaRole): Team => (role === "mafia" ? "mafia" : "village");

export type PointReason = "survive" | "protect" | "reveal" | "vote" | "villageWin" | "mafiaWin";
export type PointEntry = { reason: PointReason; points: number; round: number; target?: string };

/** What a player learned privately (sent only to them). */
export type Note =
  | { kind: "check"; round: number; target: string; isMafia: boolean }
  | { kind: "watch"; round: number; target: string; wentOut: boolean }
  | { kind: "rumour"; round: number; pair: [string, string] };

export type NightOutcome = {
  round: number;
  /** The player the Mafia went for (public in the morning, as in the design). */
  target: string | null;
  killed: string | null;
  saved: boolean;
};

export type DayOutcome = {
  round: number;
  tally: Record<string, number>;
  skips: number;
  exiled: string | null;
  /** Whether the exiled player was Mafia (public). */
  exiledWasMafia: boolean | null;
};

export type MafiaState = {
  kind: "mafia";
  phase: MafiaPhase;
  gameId: string | null;
  round: number;
  players: string[];
  roles: Record<string, MafiaRole>;
  alive: Record<string, boolean>;
  ready: string[];
  startedAt: number;
  gameStartedAt: number;
  lastProtected: string | null;
  lastNight: NightOutcome | null;
  lastDay: DayOutcome | null;
  notes: Record<string, Note[]>;
  log: Record<string, PointEntry[]>;
  winner: Team | null;
};

export type MafiaError = "wrong_phase" | "need_players" | "too_many_players" | "not_player" | "dead" | "bad_target" | "too_early";

export type MafiaAction =
  | { type: "start"; gameId: string; players: string[]; rng: Rng; now: number }
  | { type: "ready"; seatId: string; now: number }
  /** Host moves on (roles → night, morning → day, verdict → night). */
  | { type: "advance"; now: number }
  /** Resolves the night with every submitted choice (seat → target, null = no choice). */
  | { type: "night"; actions: Record<string, string | null>; rng: Rng; now: number; force: boolean }
  /** Resolves the day vote (voter → target, null = skip). */
  | { type: "day"; votes: Record<string, string | null>; now: number; force: boolean }
  | { type: "remove"; seatId: string }
  | { type: "lobby" };

export type MafiaResult = { ok: true; state: MafiaState } | { ok: false; error: MafiaError };

export function createMafiaState(): MafiaState {
  return {
    kind: "mafia",
    phase: "lobby",
    gameId: null,
    round: 0,
    players: [],
    roles: {},
    alive: {},
    ready: [],
    startedAt: 0,
    gameStartedAt: 0,
    lastProtected: null,
    lastNight: null,
    lastDay: null,
    notes: {},
    log: {},
    winner: null,
  };
}

/** How many of each role for n players. */
export function roleDeck(n: number): MafiaRole[] {
  const mafia = n <= 7 ? 1 : n <= 10 ? 2 : 3;
  const deck: MafiaRole[] = [...Array<MafiaRole>(mafia).fill("mafia"), "mukhtar", "hakim"];
  if (n >= 6) deck.push("umm_arif");
  if (n >= 7) deck.push("nosy");
  while (deck.length < n) deck.push("villager");
  return deck.slice(0, n);
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const living = (s: MafiaState) => s.players.filter((p) => s.alive[p]);
export const livingMafia = (s: MafiaState) => living(s).filter((p) => s.roles[p] === "mafia");

/** Is this a valid night choice for this player? (null = no choice, always allowed.) */
export function validNightTarget(s: MafiaState, seat: string, target: string | null): boolean {
  if (target === null) return true;
  if (!s.alive[target] || !s.players.includes(target)) return false;
  const role = s.roles[seat];
  if (role === "mafia") return s.roles[target] !== "mafia";
  if (role === "mukhtar") return target !== s.lastProtected;
  return target !== seat;
}

export function validDayVote(s: MafiaState, voter: string, target: string | null): boolean {
  if (target === null) return true;
  return target !== voter && !!s.alive[target] && s.players.includes(target);
}

export function nightTimeUp(s: MafiaState, now: number): boolean {
  return now - s.startedAt >= NIGHT_SECONDS * 1000;
}
export function dayTimeUp(s: MafiaState, now: number): boolean {
  return now - s.startedAt >= DAY_SECONDS * 1000;
}

/** Village wins with no Mafia left; Mafia win once they're at least as many as everyone else. */
export function winnerOf(s: MafiaState): Team | null {
  const m = livingMafia(s).length;
  const others = living(s).length - m;
  if (m === 0) return "village";
  if (m >= others) return "mafia";
  return null;
}

function addPoints(log: Record<string, PointEntry[]>, seat: string, entry: PointEntry) {
  log[seat] = [...(log[seat] ?? []), entry];
}

export function totalPoints(entries: readonly PointEntry[] | undefined): number {
  return (entries ?? []).reduce((a, e) => a + e.points, 0);
}

function finish(s: MafiaState, winner: Team): MafiaState {
  const log = { ...s.log };
  for (const p of s.players) {
    if (teamOf(s.roles[p]) !== winner) continue;
    addPoints(log, p, winner === "village" ? { reason: "villageWin", points: POINTS.villageWin, round: s.round } : { reason: "mafiaWin", points: POINTS.mafiaWin, round: s.round });
  }
  return { ...s, phase: "final", winner, log };
}

/** The Mafia's pick: most votes among living Mafia; a tie goes to the earliest-seated target. */
function mafiaTarget(s: MafiaState, actions: Record<string, string | null>): string | null {
  const counts = new Map<string, number>();
  for (const m of livingMafia(s)) {
    const t = actions[m];
    if (t && validNightTarget(s, m, t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const best = Math.max(...counts.values());
  return s.players.find((p) => counts.get(p) === best) ?? null;
}

function resolveNight(s: MafiaState, actions: Record<string, string | null>, rng: Rng, now: number): MafiaState {
  const round = s.round;
  const valid = (seat: string) => (s.alive[seat] && validNightTarget(s, seat, actions[seat] ?? null) ? (actions[seat] ?? null) : null);
  const target = mafiaTarget(s, actions);
  const mukhtar = living(s).find((p) => s.roles[p] === "mukhtar");
  const protectedSeat = mukhtar ? valid(mukhtar) : null;
  const saved = !!target && target === protectedSeat;
  const killed = target && !saved ? target : null;

  const alive = { ...s.alive };
  if (killed) alive[killed] = false;
  const notes = { ...s.notes };
  const log = { ...s.log };
  const note = (seat: string, n: Note) => (notes[seat] = [...(notes[seat] ?? []), n]);

  for (const seat of living(s)) {
    const role = s.roles[seat];
    const t = valid(seat);
    if (role === "hakim" && t) {
      const isMafia = s.roles[t] === "mafia";
      note(seat, { kind: "check", round, target: t, isMafia });
      if (isMafia) addPoints(log, seat, { reason: "reveal", points: POINTS.reveal, round, target: t });
    }
    if (role === "nosy" && t) {
      const wentOut = ACTIVE_ROLES.has(s.roles[t]) && valid(t) !== null;
      note(seat, { kind: "watch", round, target: t, wentOut });
    }
  }
  if (saved && mukhtar) addPoints(log, mukhtar, { reason: "protect", points: POINTS.protect, round, target: target! });

  const next: MafiaState = {
    ...s,
    alive,
    notes,
    log,
    lastProtected: protectedSeat,
    lastNight: { round, target, killed, saved },
    startedAt: now,
  };

  // Everyone still in after the night earns the survival points.
  for (const seat of living(next)) addPoints(log, seat, { reason: "survive", points: POINTS.survive, round });

  // أم العريف hears a rumour at dawn: one Mafia and one other, in random order.
  const umm = living(next).find((p) => next.roles[p] === "umm_arif");
  const mafiaLeft = livingMafia(next);
  const others = living(next).filter((p) => next.roles[p] !== "mafia" && p !== umm);
  if (umm && mafiaLeft.length && others.length) {
    const m = mafiaLeft[Math.floor(rng() * mafiaLeft.length)];
    const o = others[Math.floor(rng() * others.length)];
    note(umm, { kind: "rumour", round, pair: rng() < 0.5 ? [m, o] : [o, m] });
  }

  const winner = winnerOf(next);
  return winner ? finish(next, winner) : { ...next, phase: "morning" };
}

function resolveDay(s: MafiaState, votes: Record<string, string | null>, now: number): MafiaState {
  const round = s.round;
  const tally: Record<string, number> = {};
  let skips = 0;
  const log = { ...s.log };
  for (const voter of living(s)) {
    const t = votes[voter];
    if (t === undefined) continue;
    if (t === null || !validDayVote(s, voter, t)) {
      skips++;
      continue;
    }
    tally[t] = (tally[t] ?? 0) + 1;
    if (s.roles[t] === "mafia" && s.roles[voter] !== "mafia") addPoints(log, voter, { reason: "vote", points: POINTS.vote, round, target: t });
  }
  const best = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter((k) => tally[k] === best);
  // Exile only with a single clear top choice that beats the skips.
  const exiled = best > 0 && top.length === 1 && best > skips ? top[0] : null;
  const alive = { ...s.alive };
  if (exiled) alive[exiled] = false;
  const next: MafiaState = {
    ...s,
    alive,
    log,
    startedAt: now,
    lastDay: { round, tally, skips, exiled, exiledWasMafia: exiled ? s.roles[exiled] === "mafia" : null },
  };
  const winner = winnerOf(next);
  return winner ? finish(next, winner) : { ...next, phase: "verdict" };
}

export function mafiaReducer(s: MafiaState, a: MafiaAction): MafiaResult {
  const ok = (state: MafiaState): MafiaResult => ({ ok: true, state });
  const err = (error: MafiaError): MafiaResult => ({ ok: false, error });

  switch (a.type) {
    case "start": {
      if (s.phase !== "lobby" && s.phase !== "final") return err("wrong_phase");
      if (a.players.length < MIN_PLAYERS) return err("need_players");
      if (a.players.length > MAX_PLAYERS) return err("too_many_players");
      const deck = shuffle(roleDeck(a.players.length), a.rng);
      const roles = Object.fromEntries(a.players.map((p, i) => [p, deck[i]]));
      return ok({
        ...createMafiaState(),
        phase: "roles",
        gameId: a.gameId,
        round: 1,
        players: [...a.players],
        roles,
        alive: Object.fromEntries(a.players.map((p) => [p, true])),
        startedAt: a.now,
        gameStartedAt: a.now,
      });
    }
    case "ready": {
      if (s.phase !== "roles") return err("wrong_phase");
      if (!s.players.includes(a.seatId)) return err("not_player");
      if (s.ready.includes(a.seatId)) return ok(s);
      const ready = [...s.ready, a.seatId];
      const allReady = living(s).every((p) => ready.includes(p));
      return ok(allReady ? { ...s, ready, phase: "night", startedAt: a.now } : { ...s, ready });
    }
    case "advance": {
      if (s.phase === "roles") return ok({ ...s, phase: "night", startedAt: a.now });
      if (s.phase === "morning") return ok({ ...s, phase: "day", startedAt: a.now });
      if (s.phase === "verdict") return ok({ ...s, phase: "night", round: s.round + 1, startedAt: a.now });
      return err("wrong_phase");
    }
    case "night": {
      if (s.phase !== "night") return err("wrong_phase");
      const everyone = living(s).every((p) => a.actions[p] !== undefined);
      if (!everyone && !a.force) return err("too_early");
      if (!everyone && !nightTimeUp(s, a.now)) return err("too_early");
      return ok(resolveNight(s, a.actions, a.rng, a.now));
    }
    case "day": {
      if (s.phase !== "day") return err("wrong_phase");
      const everyone = living(s).every((p) => a.votes[p] !== undefined);
      if (!everyone && !a.force) return err("too_early");
      if (!everyone && !dayTimeUp(s, a.now)) return err("too_early");
      return ok(resolveDay(s, a.votes, a.now));
    }
    case "remove": {
      if (!s.players.includes(a.seatId) || !s.alive[a.seatId] || s.phase === "lobby" || s.phase === "final") return ok(s);
      const next = { ...s, alive: { ...s.alive, [a.seatId]: false } };
      const winner = winnerOf(next);
      return ok(winner ? finish(next, winner) : next);
    }
    case "lobby":
      if (s.phase !== "final") return err("wrong_phase");
      return ok({ ...createMafiaState(), gameId: null });
  }
}

/** Final standings: everyone's points (with their log) and XP. */
export function mafiaFinal(s: MafiaState) {
  return s.players
    .map((seatId) => {
      const points = totalPoints(s.log[seatId]);
      return { seatId, role: s.roles[seatId], team: teamOf(s.roles[seatId]), alive: !!s.alive[seatId], points, xp: Math.floor(points / 10), log: s.log[seatId] ?? [] };
    })
    .sort((a, b) => b.points - a.points);
}
