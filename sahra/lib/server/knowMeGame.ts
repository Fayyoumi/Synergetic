import "server-only";
import { randomInt } from "node:crypto";
import {
  ANSWER_SECONDS,
  answerTimeUp,
  createKnowMeState,
  currentRound,
  everyonePicked,
  knowMeFinal,
  knowMeReducer,
  MAX_ROUNDS,
  validPick,
  type KnowMeAction,
  type KnowMeQuestion,
  type KnowMeState,
} from "@/lib/game/knowMe";
import { seededRng } from "@/lib/game/round";
import type { RoomMood } from "@/lib/rooms/api";
import type { GameCommand, GameErrorCode, KnowMePublicView, SecretView } from "@/lib/rooms/game";
import { logEvent } from "./events";
import type { GameOutcome, RoomGameService, RoomRow } from "./roomGame";

const fail = (error: GameErrorCode): GameOutcome => ({ ok: false, error });
const MOOD_ORDER: RoomMood[] = ["family", "friends", "roast"];

function stateOf(room: RoomRow): KnowMeState {
  const s = room.game_state;
  return s && s.kind === "know_me" ? (s as unknown as KnowMeState) : createKnowMeState();
}

/** Server side of "Do you know me?". Picks are server-only rows; the answer stays hidden until the reveal. */
export class KnowMeGame {
  constructor(private svc: RoomGameService) {}

  private get db() {
    return this.svc.db;
  }

  async command(room: RoomRow, role: "host" | "player", cmd: GameCommand): Promise<GameOutcome> {
    const state = stateOf(room);
    const now = Date.now();
    let action: KnowMeAction;
    switch (cmd.action) {
      case "start": {
        if (role !== "host") return fail("not_host");
        const seats = (await this.svc.seats(room.id)).map((s) => s.id);
        if (seats.length < 3) return fail("need_players");
        const questions = await this.questions(room.mood ?? "family");
        if (questions.length === 0) return fail("no_questions");
        const { data: game, error } = await this.db
          .from("games")
          .insert({ room_id: room.id, type: "know_me", settings: { rounds: Math.min(seats.length, questions.length, MAX_ROUNDS) } })
          .select("id")
          .single<{ id: string }>();
        if (error) throw error;
        action = { type: "start", gameId: game.id, players: seats, questions, rng: seededRng(randomInt(0, 2 ** 31)), now };
        break;
      }
      case "advance": {
        if (role !== "host") return fail("not_host");
        const joined = state.phase === "reveal" ? (await this.svc.seats(room.id)).map((s) => s.id).filter((id) => !state.players.includes(id)) : [];
        action = { type: "advance", now, joined };
        break;
      }
      case "timeup":
        if (cmd.index !== state.index || state.phase !== "answer_open") return { ok: true, game: await this.view(room) };
        if (!answerTimeUp(state, now)) return fail("too_early");
        return this.reveal(room, state, true);
      case "lobby":
        if (role !== "host") return fail("not_host");
        action = { type: "lobby" };
        break;
      default:
        return fail("bad_request");
    }
    const result = knowMeReducer(state, action);
    if (!result.ok) return fail(result.error);
    const next = result.state;
    if (next.phase === "final" && state.phase !== "final") return this.finish(room, next);
    const status = action.type === "start" ? "playing" : action.type === "lobby" ? "lobby" : undefined;
    if (!(await this.svc.commit(room, next, status))) return fail("conflict");
    if (action.type === "start") void logEvent("game_started", { type: "know_me", players: next.players.length }, { profileId: this.svc.userId, roomId: room.id });
    if (action.type === "lobby") void logEvent("play_again_clicked", { type: "know_me" }, { profileId: this.svc.userId, roomId: room.id });
    return this.publish({ ...room, state_version: room.state_version + 1 }, next);
  }

  /** A phone's pick: the hot seat's answer, or a guess. One per player per round. */
  async pick(room: RoomRow, input: { index: number; choice: number }): Promise<GameOutcome> {
    const state = stateOf(room);
    if (state.phase !== "answer_open" || !state.gameId) return fail("not_playing");
    if (input.index !== state.index) return fail("stale_round");
    const seat = await this.mySeat(room.id);
    if (!seat || !state.players.includes(seat)) return fail("not_member");
    if (!validPick(state, seat, input.choice)) return fail("bad_request");
    if (answerTimeUp(state, Date.now())) return fail("time_up");
    const { error } = await this.db.from("knowme_picks").insert({ game_id: state.gameId, round: state.index, seat_id: seat, choice: input.choice });
    if (error) {
      if (error.code === "23505") return fail("already_picked");
      throw error;
    }
    const picks = await this.picks(state);
    if (everyonePicked(state, picks)) {
      const r = await this.reveal(room, state, false);
      if (r.ok) return r;
    }
    await this.svc.send(room.code, { v: 1, type: "answered", index: state.index, seatId: seat });
    return { ok: true, game: await this.toView(state) };
  }

  private async reveal(room: RoomRow, state: KnowMeState, force: boolean): Promise<GameOutcome> {
    const result = knowMeReducer(state, { type: "reveal", index: state.index, picks: await this.picks(state), now: Date.now(), force });
    if (!result.ok) return result.error === "too_early" ? fail("too_early") : { ok: true, game: await this.view(room) };
    if (!(await this.svc.commit(room, result.state))) {
      const fresh = await this.svc.load(room.code);
      return { ok: true, game: await this.view(fresh!) };
    }
    return this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
  }

  private async finish(room: RoomRow, state: KnowMeState): Promise<GameOutcome> {
    const standings = knowMeFinal(state);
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
      { type: "know_me", duration_sec: Math.round((Date.now() - state.gameStartedAt) / 1000), rounds: state.results.length, players: scores.length },
      { profileId: this.svc.userId, roomId: room.id },
    );
    return this.publish({ ...room, state_version: room.state_version + 1 }, state);
  }

  async remove(room: RoomRow, seatId: string) {
    const state = stateOf(room);
    const result = knowMeReducer(state, { type: "remove", seatId });
    if (!result.ok || result.state === state) return;
    if (result.state.phase === "final" && state.phase !== "final") {
      await this.finish(room, result.state);
      return;
    }
    if (await this.svc.commit(room, result.state)) await this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
  }

  async secret(room: RoomRow): Promise<SecretView | null> {
    const state = stateOf(room);
    if (state.phase !== "answer_open") return null;
    const seat = await this.mySeat(room.id);
    if (!seat) return null;
    const picks = await this.picks(state);
    return seat in picks ? { kind: "know_me_pick", index: state.index, choice: picks[seat] } : null;
  }

  // ------------------------------------------------------------- data

  private async questions(mood: RoomMood): Promise<KnowMeQuestion[]> {
    const moods = MOOD_ORDER.slice(0, MOOD_ORDER.indexOf(mood) + 1);
    const { data } = await this.db.from("knowme_questions").select("id, text, options").eq("status", "approved").eq("lang", "ar").in("mood_min", moods);
    return (data ?? []) as KnowMeQuestion[];
  }

  private async picks(state: KnowMeState): Promise<Record<string, number>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("knowme_picks").select("seat_id, choice").eq("game_id", state.gameId).eq("round", state.index);
    return Object.fromEntries((data ?? []).map((r) => [r.seat_id as string, r.choice as number]));
  }

  private async mySeat(roomId: string): Promise<string | null> {
    const { data } = await this.db.from("room_players").select("id").eq("room_id", roomId).eq("profile_id", this.svc.userId).is("removed_at", null).maybeSingle<{ id: string }>();
    return data?.id ?? null;
  }

  // ------------------------------------------------------------- views

  private async publish(room: RoomRow, state: KnowMeState): Promise<GameOutcome> {
    const game = await this.toView(state);
    await this.svc.send(room.code, { v: 1, type: "state", game });
    return { ok: true, game };
  }

  async view(room: RoomRow): Promise<KnowMePublicView> {
    return this.toView(stateOf(room));
  }

  private async toView(state: KnowMeState): Promise<KnowMePublicView> {
    const round = state.phase === "answer_open" || state.phase === "reveal" ? currentRound(state) : null;
    const picked = state.phase === "answer_open" ? Object.keys(await this.picks(state)) : [];
    const res = state.phase === "reveal" ? state.lastResult : null;
    let final: KnowMePublicView["final"] = null;
    if (state.phase === "final") {
      // "Best known": the hot seat the most people guessed right.
      const best = [...state.results].filter((r) => state.players.includes(r.hotSeat)).sort((a, b) => b.correct.length - a.correct.length)[0];
      final = { standings: knowMeFinal(state), bestKnown: best && best.correct.length > 0 ? { seatId: best.hotSeat, correct: best.correct.length } : null };
    }
    return {
      v: 1,
      kind: "know_me",
      phase: state.phase,
      index: state.index,
      total: state.rounds.length,
      answerSeconds: ANSWER_SECONDS,
      startedAt: state.startedAt,
      players: state.players,
      hotSeat: round?.hotSeat ?? null,
      question: round ? { text: round.question.text, options: round.question.options } : null,
      picked,
      scores: state.scores,
      result: res ? { answer: res.answer, guesses: res.guesses, correct: res.correct, hotPoints: res.hotPoints } : null,
      final,
      serverNow: Date.now(),
    };
  }
}
