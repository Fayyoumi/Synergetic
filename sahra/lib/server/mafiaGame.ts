import "server-only";
import { randomInt } from "node:crypto";
import {
  DAY_SECONDS,
  NIGHT_SECONDS,
  createMafiaState,
  dayTimeUp,
  livingMafia,
  mafiaFinal,
  mafiaReducer,
  nightTimeUp,
  roleDeck,
  validDayVote,
  validNightTarget,
  type MafiaAction,
  type MafiaRole,
  type MafiaState,
} from "@/lib/game/mafia";
import { seededRng } from "@/lib/game/round";
import type { GameCommand, GameErrorCode, MafiaPublicView, SecretView } from "@/lib/rooms/game";
import { logEvent } from "./events";
import type { GameOutcome, RoomGameService, RoomRow } from "./roomGame";

const fail = (error: GameErrorCode): GameOutcome => ({ ok: false, error });
const rng = () => seededRng(randomInt(0, 2 ** 31));

function stateOf(room: RoomRow): MafiaState {
  const s = room.game_state;
  return s && s.kind === "mafia" ? (s as unknown as MafiaState) : createMafiaState();
}

type Phase = "night" | "day";

/**
 * Server side of Mafia. The host drives the flow; every choice is checked here and
 * stored in `mafia_actions` (server-only). Roles and results reach each player only on
 * their own private channel; the public state never contains a role before the final.
 */
export class MafiaGame {
  constructor(private svc: RoomGameService) {}

  private get db() {
    return this.svc.db;
  }

  async command(room: RoomRow, role: "host" | "player", cmd: GameCommand): Promise<GameOutcome> {
    const state = stateOf(room);
    const now = Date.now();
    let action: MafiaAction;
    switch (cmd.action) {
      case "start": {
        if (role !== "host") return fail("not_host");
        const seats = (await this.svc.seats(room.id)).map((s) => s.id);
        if (seats.length < 5) return fail("need_players");
        if (seats.length > 12) return fail("too_many_players");
        const { data: game, error } = await this.db
          .from("games")
          .insert({ room_id: room.id, type: "mafia", settings: { players: seats.length, roles: roleDeck(seats.length) } })
          .select("id")
          .single<{ id: string }>();
        if (error) throw error;
        action = { type: "start", gameId: game.id, players: seats, rng: rng(), now };
        break;
      }
      case "ready": {
        const seat = await this.mySeat(room.id);
        if (!seat) return fail("not_member");
        action = { type: "ready", seatId: seat, now };
        break;
      }
      case "advance":
        if (role !== "host") return fail("not_host");
        action = { type: "advance", now };
        break;
      case "timeup":
        if (cmd.index !== state.round) return { ok: true, game: await this.view(room) };
        if (state.phase === "night") {
          if (!nightTimeUp(state, now)) return fail("too_early");
          return this.resolve(room, state, "night", true);
        }
        if (state.phase === "day") {
          if (!dayTimeUp(state, now)) return fail("too_early");
          return this.resolve(room, state, "day", true);
        }
        return { ok: true, game: await this.view(room) };
      case "lobby":
        if (role !== "host") return fail("not_host");
        action = { type: "lobby" };
        break;
      default:
        return fail("bad_request");
    }

    const result = mafiaReducer(state, action);
    if (!result.ok) return fail(result.error === "not_player" ? "not_member" : result.error);
    const next = result.state;
    if (next === state) return { ok: true, game: await this.view(room) };
    const status = action.type === "start" ? "playing" : action.type === "lobby" ? "lobby" : undefined;
    if (!(await this.svc.commit(room, next, status))) return fail("conflict");
    const bumped = { ...room, state_version: room.state_version + 1 };
    if (action.type === "start") {
      void logEvent("game_started", { type: "mafia", players: next.players.length }, { profileId: this.svc.userId, roomId: room.id });
      await this.sendSecrets(bumped, next, next.players);
    }
    if (action.type === "lobby") void logEvent("play_again_clicked", { type: "mafia" }, { profileId: this.svc.userId, roomId: room.id });
    return this.publish(bumped, next);
  }

  /** A night choice or a day vote from a phone. One per player per phase; checked against the rules. */
  async act(room: RoomRow, input: { round: number; phase: Phase; target: string | null }): Promise<GameOutcome> {
    const state = stateOf(room);
    if (state.phase !== input.phase || !state.gameId) return fail("not_playing");
    if (input.round !== state.round) return fail("stale_round");
    const seat = await this.mySeat(room.id);
    if (!seat || !state.players.includes(seat)) return fail("not_member");
    if (!state.alive[seat]) return fail("dead");
    const valid = input.phase === "night" ? validNightTarget(state, seat, input.target) : validDayVote(state, seat, input.target);
    if (!valid) return fail(input.target === seat ? "self_vote" : "bad_target");
    const timeUp = input.phase === "night" ? nightTimeUp(state, Date.now()) : dayTimeUp(state, Date.now());
    if (timeUp) return fail("time_up");

    const { error } = await this.db
      .from("mafia_actions")
      .insert({ game_id: state.gameId, round: state.round, phase: input.phase, actor_id: seat, target_id: input.target });
    if (error) {
      if (error.code === "23505") return fail("already_acted");
      throw error;
    }

    const actions = await this.actions(state, input.phase);
    const everyone = state.players.filter((p) => state.alive[p]).every((p) => p in actions);
    if (everyone) {
      const resolved = await this.resolve(room, state, input.phase, false);
      if (resolved.ok) return resolved;
    }
    // Mafia partners see each other's picks as they come in.
    if (input.phase === "night" && state.roles[seat] === "mafia") {
      await this.sendSecrets(room, state, livingMafia(state).filter((m) => m !== seat));
    }
    return this.publish(room, state);
  }

  private async resolve(room: RoomRow, state: MafiaState, phase: Phase, force: boolean): Promise<GameOutcome> {
    const actions = await this.actions(state, phase);
    const now = Date.now();
    const result = mafiaReducer(state, phase === "night" ? { type: "night", actions, rng: rng(), now, force } : { type: "day", votes: actions, now, force });
    if (!result.ok) return result.error === "too_early" ? fail("too_early") : { ok: true, game: await this.view(room) };
    const next = result.state;
    if (next.phase === "final") return this.finish(room, next);
    if (!(await this.svc.commit(room, next))) {
      const fresh = await this.svc.load(room.code);
      return { ok: true, game: await this.view(fresh!) };
    }
    const bumped = { ...room, state_version: room.state_version + 1 };
    // New notes for الحكيم, الجار الفضولي and أم العريف (and fresh choices for everyone).
    if (phase === "night") await this.sendSecrets(bumped, next, next.players.filter((p) => next.alive[p]));
    return this.publish(bumped, next);
  }

  private async finish(room: RoomRow, state: MafiaState): Promise<GameOutcome> {
    const standings = mafiaFinal(state);
    const { data: seatRows } = await this.db.from("room_players").select("id, profile_id").in("id", state.players);
    const scores = [];
    for (const s of standings) {
      const profile = seatRows?.find((r) => r.id === s.seatId)?.profile_id as string | undefined;
      let first = false;
      if (profile) {
        const { count } = await this.db.from("scores").select("id", { count: "exact", head: true }).eq("profile_id", profile);
        first = (count ?? 0) === 0;
      }
      scores.push({ room_player_id: s.seatId, points: s.points, xp: s.xp, badges: first ? ["first_round"] : [] });
    }
    const { data: ok, error } = await this.db.rpc("room_game_finish", {
      p_room: room.id,
      p_version: room.state_version,
      p_state: state,
      p_game: state.gameId,
      p_scores: scores,
    });
    if (error) throw error;
    if (ok !== true) {
      const fresh = await this.svc.load(room.code);
      return { ok: true, game: await this.view(fresh!) };
    }
    void logEvent(
      "game_finished",
      { type: "mafia", duration_sec: Math.round((Date.now() - state.gameStartedAt) / 1000), winner: state.winner, rounds: state.round, players: state.players.length },
      { profileId: this.svc.userId, roomId: room.id },
    );
    return this.publish({ ...room, state_version: room.state_version + 1 }, state);
  }

  async remove(room: RoomRow, seatId: string) {
    const state = stateOf(room);
    const result = mafiaReducer(state, { type: "remove", seatId });
    if (!result.ok || result.state === state) return;
    if (result.state.phase === "final") {
      await this.finish(room, result.state);
      return;
    }
    if (await this.svc.commit(room, result.state)) await this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
  }

  // ------------------------------------------------------------- data

  private async actions(state: MafiaState, phase: Phase): Promise<Record<string, string | null>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("mafia_actions").select("actor_id, target_id").eq("game_id", state.gameId).eq("round", state.round).eq("phase", phase);
    return Object.fromEntries((data ?? []).map((r) => [r.actor_id as string, (r.target_id as string | null) ?? null]));
  }

  private async mySeat(roomId: string): Promise<string | null> {
    const { data } = await this.db
      .from("room_players")
      .select("id")
      .eq("room_id", roomId)
      .eq("profile_id", this.svc.userId)
      .is("removed_at", null)
      .maybeSingle<{ id: string }>();
    return data?.id ?? null;
  }

  private async secretFor(state: MafiaState, seat: string): Promise<SecretView | null> {
    const role = state.roles[seat];
    if (!role || state.phase === "lobby") return null;
    const phase: Phase | null = state.phase === "night" ? "night" : state.phase === "day" ? "day" : null;
    const actions = phase ? await this.actions(state, phase) : {};
    const partners = role === "mafia" ? state.players.filter((p) => p !== seat && state.roles[p] === "mafia") : [];
    return {
      kind: "mafia_role",
      role,
      partners,
      notes: state.notes[seat] ?? [],
      lastProtected: role === "mukhtar" ? state.lastProtected : null,
      partnerPicks: role === "mafia" && phase === "night" ? Object.fromEntries(partners.filter((p) => p in actions).map((p) => [p, actions[p]])) : {},
      myChoice: phase && seat in actions ? { round: state.round, phase, target: actions[seat] } : null,
    };
  }

  private async sendSecrets(room: RoomRow, state: MafiaState, seats: string[]) {
    await Promise.all(
      seats.map(async (seat) => {
        const secret = await this.secretFor(state, seat);
        if (secret) await this.svc.sendSecret(room.code, seat, secret);
      }),
    );
  }

  /** The caller's private Mafia data (role, partners, notes), for re-syncing after a reconnect. */
  async secret(room: RoomRow): Promise<SecretView | null> {
    const seat = await this.mySeat(room.id);
    return seat ? this.secretFor(stateOf(room), seat) : null;
  }

  // ------------------------------------------------------------- views

  private async publish(room: RoomRow, state: MafiaState): Promise<GameOutcome> {
    const game = await this.toView(state);
    await this.svc.send(room.code, { v: 1, type: "state", game });
    return { ok: true, game };
  }

  async view(room: RoomRow): Promise<MafiaPublicView> {
    return this.toView(stateOf(room));
  }

  private async toView(state: MafiaState): Promise<MafiaPublicView> {
    const phase: Phase | null = state.phase === "night" ? "night" : state.phase === "day" ? "day" : null;
    const acted = phase ? Object.keys(await this.actions(state, phase)) : [];
    const roleCounts: Partial<Record<MafiaRole, number>> = {};
    for (const r of Object.values(state.roles)) roleCounts[r] = (roleCounts[r] ?? 0) + 1;
    const final = state.phase === "final" && state.winner ? { winner: state.winner, players: mafiaFinal(state) } : null;
    return {
      v: 1,
      kind: "mafia",
      phase: state.phase,
      round: state.round,
      players: state.players,
      alive: state.alive,
      ready: state.ready,
      acted,
      startedAt: state.startedAt,
      nightSeconds: NIGHT_SECONDS,
      daySeconds: DAY_SECONDS,
      roleCounts,
      lastNight: state.phase === "morning" || state.phase === "day" || state.phase === "verdict" || state.phase === "final" ? state.lastNight : null,
      lastDay: state.phase === "verdict" || state.phase === "final" ? state.lastDay : null,
      final,
      serverNow: Date.now(),
    };
  }
}
