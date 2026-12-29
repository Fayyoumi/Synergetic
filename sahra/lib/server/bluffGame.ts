import "server-only";
import { randomInt } from "node:crypto";
import blocklist from "@/content/blocklist.json";
import { createTextFilter } from "@/lib/content/textFilter";
import {
  bestLiar,
  bluffFinal,
  bluffReducer,
  checkEntry,
  createBluffState,
  currentFact,
  everyonePicked,
  everyoneWrote,
  phaseTimeUp,
  pickableBy,
  validPick,
  PICK_SECONDS,
  ROUNDS,
  WRITE_SECONDS,
  type BluffAction,
  type BluffFact,
  type BluffState,
} from "@/lib/game/bluff";
import { seededRng } from "@/lib/game/round";
import type { RoomMood } from "@/lib/rooms/api";
import type { BluffPublicView, BluffRequest, GameCommand, GameErrorCode, SecretView } from "@/lib/rooms/game";
import { logEvent } from "./events";
import type { GameOutcome, RoomGameService, RoomRow } from "./roomGame";

const fail = (error: GameErrorCode): GameOutcome => ({ ok: false, error });
const MOOD_ORDER: RoomMood[] = ["family", "friends", "roast"];
const filterText = createTextFilter(blocklist);

/** The "answered" broadcast's index for this game: two steps per round (write, then pick). */
export const bluffStep = (index: number, phase: "write_open" | "pick_open") => index * 2 + (phase === "pick_open" ? 1 : 0);

function stateOf(room: RoomRow): BluffState {
  const s = room.game_state;
  return s && s.kind === "bluff" ? (s as unknown as BluffState) : createBluffState();
}

/** Server side of "True or made up?". The real answer, the fakes and the picks never reach a client before the reveal. */
export class BluffGame {
  constructor(private svc: RoomGameService) {}

  private get db() {
    return this.svc.db;
  }

  async command(room: RoomRow, role: "host" | "player", cmd: GameCommand): Promise<GameOutcome> {
    const state = stateOf(room);
    const now = Date.now();
    let action: BluffAction;
    switch (cmd.action) {
      case "start": {
        if (role !== "host") return fail("not_host");
        const seats = (await this.svc.seats(room.id)).map((s) => s.id);
        if (seats.length < 3) return fail("need_players");
        const facts = await this.facts(room.mood ?? "family");
        if (facts.length === 0) return fail("no_questions");
        const { data: game, error } = await this.db
          .from("games")
          .insert({ room_id: room.id, type: "bluff", settings: { rounds: Math.min(ROUNDS, facts.length) } })
          .select("id")
          .single<{ id: string }>();
        if (error) throw error;
        action = { type: "start", gameId: game.id, players: seats, facts, rng: seededRng(randomInt(0, 2 ** 31)), now };
        break;
      }
      case "advance": {
        if (role !== "host") return fail("not_host");
        const joined = state.phase === "reveal" ? (await this.svc.seats(room.id)).map((s) => s.id).filter((id) => !state.players.includes(id)) : [];
        action = { type: "advance", now, joined };
        break;
      }
      case "timeup":
        if (cmd.index !== state.index || (state.phase !== "write_open" && state.phase !== "pick_open")) return { ok: true, game: await this.view(room) };
        if (!phaseTimeUp(state, now)) return fail("too_early");
        return this.close(room, state, true);
      case "lobby":
        if (role !== "host") return fail("not_host");
        action = { type: "lobby" };
        break;
      default:
        return fail("bad_request");
    }
    const result = bluffReducer(state, action);
    if (!result.ok) return fail(result.error);
    const next = result.state;
    if (next.phase === "final" && state.phase !== "final") return this.finish(room, next);
    const status = action.type === "start" ? "playing" : action.type === "lobby" ? "lobby" : undefined;
    if (!(await this.svc.commit(room, next, status))) return fail("conflict");
    if (action.type === "start") void logEvent("game_started", { type: "bluff", players: next.players.length }, { profileId: this.svc.userId, roomId: room.id });
    if (action.type === "lobby") void logEvent("play_again_clicked", { type: "bluff" }, { profileId: this.svc.userId, roomId: room.id });
    return this.publish({ ...room, state_version: room.state_version + 1 }, next);
  }

  /** A phone writes its fake answer, or picks the one it thinks is real. One of each per round. */
  async act(room: RoomRow, input: BluffRequest): Promise<GameOutcome & { secret?: SecretView | null }> {
    const state = stateOf(room);
    if (!state.gameId || (state.phase !== "write_open" && state.phase !== "pick_open")) return fail("not_playing");
    if (input.index !== state.index) return fail("stale_round");
    const seat = await this.mySeat(room.id);
    if (!seat || !state.players.includes(seat)) return fail("not_member");
    if (phaseTimeUp(state, Date.now())) return fail("time_up");

    if (input.action === "write") {
      if (state.phase !== "write_open") return fail("wrong_phase");
      const check = checkEntry(state, seat, input.text);
      if (check === "too_true" || check === "too_long") return fail(check);
      if (check !== "ok") return fail("bad_request");
      const filtered = filterText(input.text.trim());
      if (filtered.flagged) return fail("flagged");
      const { error } = await this.db.from("bluff_entries").insert({ game_id: state.gameId, round: state.index, seat_id: seat, text: input.text.trim() });
      if (error) {
        if (error.code === "23505") return fail("already_written");
        throw error;
      }
      if (everyoneWrote(state, await this.entries(state))) {
        const r = await this.close(room, state, false);
        if (r.ok) return r;
      }
    } else {
      if (state.phase !== "pick_open") return fail("wrong_phase");
      if (!validPick(state, seat, input.choice)) return fail("bad_request");
      const { error } = await this.db.from("bluff_picks").insert({ game_id: state.gameId, round: state.index, seat_id: seat, choice: input.choice });
      if (error) {
        if (error.code === "23505") return fail("already_picked");
        throw error;
      }
      if (everyonePicked(state, await this.picks(state))) {
        const r = await this.close(room, state, false);
        if (r.ok) return r;
      }
    }
    await this.svc.send(room.code, { v: 1, type: "answered", index: bluffStep(state.index, state.phase), seatId: seat });
    return { ok: true, game: await this.toView(state) };
  }

  /** Ends the writing (builds the options) or the picking (scores the round). */
  private async close(room: RoomRow, state: BluffState, force: boolean): Promise<GameOutcome> {
    const now = Date.now();
    const result =
      state.phase === "write_open"
        ? bluffReducer(state, { type: "close_write", index: state.index, entries: await this.entries(state), rng: seededRng(randomInt(0, 2 ** 31)), now, force })
        : bluffReducer(state, { type: "close_pick", index: state.index, picks: await this.picks(state), now, force });
    if (!result.ok) return result.error === "too_early" ? fail("too_early") : { ok: true, game: await this.view(room) };
    if (!(await this.svc.commit(room, result.state))) {
      const fresh = await this.svc.load(room.code);
      return { ok: true, game: await this.view(fresh!) };
    }
    const out = await this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
    // Tell each author which options are theirs, so their phone greys them out.
    if (result.state.phase === "pick_open") {
      const authors = new Set(result.state.options.flatMap((o) => o.authors));
      await Promise.all([...authors].map((seat) => this.sendMine(room.code, result.state, seat)));
    }
    return out;
  }

  private async sendMine(code: string, state: BluffState, seat: string) {
    const secret = await this.secretFor(state, seat);
    if (secret) await this.svc.sendSecret(code, seat, secret);
  }

  private async finish(room: RoomRow, state: BluffState): Promise<GameOutcome> {
    const standings = bluffFinal(state);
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
    const { data: ok, error } = await this.db.rpc("room_game_finish", { p_room: room.id, p_version: room.state_version, p_state: state, p_game: state.gameId, p_scores: scores });
    if (error) throw error;
    if (ok !== true) return fail("conflict");
    void logEvent(
      "game_finished",
      { type: "bluff", duration_sec: Math.round((Date.now() - state.gameStartedAt) / 1000), rounds: state.results.length, players: scores.length },
      { profileId: this.svc.userId, roomId: room.id },
    );
    return this.publish({ ...room, state_version: room.state_version + 1 }, state);
  }

  async remove(room: RoomRow, seatId: string) {
    const state = stateOf(room);
    const result = bluffReducer(state, { type: "remove", seatId });
    if (!result.ok || result.state === state) return;
    if (result.state.phase === "final" && state.phase !== "final") {
      await this.finish(room, result.state);
      return;
    }
    if (await this.svc.commit(room, result.state)) await this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
  }

  async secret(room: RoomRow): Promise<SecretView | null> {
    const seat = await this.mySeat(room.id);
    return seat ? this.secretFor(stateOf(room), seat) : null;
  }

  private async secretFor(state: BluffState, seat: string): Promise<SecretView | null> {
    if (state.phase !== "write_open" && state.phase !== "pick_open") return null;
    const text = (await this.entries(state))[seat] ?? null;
    const pick = state.phase === "pick_open" ? ((await this.picks(state))[seat] ?? null) : null;
    const mine = state.phase === "pick_open" ? state.options.map((_, i) => i).filter((i) => !pickableBy(state.options, seat).includes(i)) : [];
    return { kind: "bluff_mine", index: state.index, text, mine, pick };
  }

  // ------------------------------------------------------------- data

  private async facts(mood: RoomMood): Promise<BluffFact[]> {
    const moods = MOOD_ORDER.slice(0, MOOD_ORDER.indexOf(mood) + 1);
    const { data } = await this.db.from("bluff_facts").select("id, text, answer, decoys").eq("status", "approved").eq("lang", "ar").in("mood_min", moods);
    return (data ?? []) as BluffFact[];
  }

  private async entries(state: BluffState): Promise<Record<string, string>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("bluff_entries").select("seat_id, text").eq("game_id", state.gameId).eq("round", state.index);
    return Object.fromEntries((data ?? []).map((r) => [r.seat_id as string, r.text as string]));
  }

  private async picks(state: BluffState): Promise<Record<string, number>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("bluff_picks").select("seat_id, choice").eq("game_id", state.gameId).eq("round", state.index);
    return Object.fromEntries((data ?? []).map((r) => [r.seat_id as string, r.choice as number]));
  }

  private async mySeat(roomId: string): Promise<string | null> {
    const { data } = await this.db.from("room_players").select("id").eq("room_id", roomId).eq("profile_id", this.svc.userId).is("removed_at", null).maybeSingle<{ id: string }>();
    return data?.id ?? null;
  }

  // ------------------------------------------------------------- views

  private async publish(room: RoomRow, state: BluffState): Promise<GameOutcome> {
    const game = await this.toView(state);
    await this.svc.send(room.code, { v: 1, type: "state", game });
    return { ok: true, game };
  }

  async view(room: RoomRow): Promise<BluffPublicView> {
    return this.toView(stateOf(room));
  }

  private async toView(state: BluffState): Promise<BluffPublicView> {
    const fact = state.phase === "write_open" || state.phase === "pick_open" || state.phase === "reveal" ? currentFact(state) : null;
    const written = state.phase === "write_open" ? Object.keys(await this.entries(state)) : [];
    const picked = state.phase === "pick_open" ? Object.keys(await this.picks(state)) : [];
    const res = state.phase === "reveal" ? state.lastResult : null;
    return {
      v: 1,
      kind: "bluff",
      phase: state.phase,
      index: state.index,
      total: state.facts.length,
      writeSeconds: WRITE_SECONDS,
      pickSeconds: PICK_SECONDS,
      startedAt: state.startedAt,
      players: state.players,
      fact: fact?.text ?? null,
      written,
      options: state.phase === "pick_open" || state.phase === "reveal" ? state.options.map((o) => o.text) : [],
      picked,
      scores: state.scores,
      result: res
        ? {
            truth: res.options.findIndex((o) => o.truth),
            options: res.options.map((o, i) => ({ authors: o.authors, decoy: o.decoy, pickers: Object.keys(res.picks).filter((s) => res.picks[s] === i) })),
            truthPickers: res.truthPickers,
            points: res.points,
          }
        : null,
      final: state.phase === "final" ? { standings: bluffFinal(state), bestLiar: bestLiar(state) } : null,
      serverNow: Date.now(),
    };
  }
}
