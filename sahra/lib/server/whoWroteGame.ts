import "server-only";
import { langsFor, preferLang, type ContentLocale } from "@/lib/content/lang";
import { randomInt } from "node:crypto";
import blocklist from "@/content/blocklist.json";
import { createTextFilter } from "@/lib/content/textFilter";
import { whoWroteBadges } from "@/lib/game/badges";
import { seededRng } from "@/lib/game/round";
import {
  checkEntry,
  createWhoWroteState,
  currentCard,
  currentPrompt,
  everyoneGuessed,
  everyoneWrote,
  phaseTimeUp,
  pokerFace,
  validGuess,
  whoWroteFinal,
  whoWroteReducer,
  GUESS_SECONDS,
  MIN_PLAYERS,
  SETS,
  WRITE_SECONDS,
  type WhoWroteAction,
  type WhoWrotePrompt,
  type WhoWroteState,
} from "@/lib/game/whoWrote";
import type { RoomMood } from "@/lib/rooms/api";
import type { GameCommand, GameErrorCode, SecretView, WhoWrotePublicView, WhoWroteRequest } from "@/lib/rooms/game";
import { logEvent } from "./events";
import type { GameOutcome, RoomGameService, RoomRow } from "./roomGame";

const fail = (error: GameErrorCode): GameOutcome => ({ ok: false, error });
const MOOD_ORDER: RoomMood[] = ["family", "friends", "roast"];
const filterText = createTextFilter(blocklist);

function stateOf(room: RoomRow): WhoWroteState {
  const s = room.game_state;
  return s && s.kind === "who_wrote" ? (s as unknown as WhoWroteState) : createWhoWroteState();
}

/** Server side of "Who wrote it?". Authors stay hidden until the reveal, and skipped cards never name anyone. */
export class WhoWroteGame {
  constructor(private svc: RoomGameService) {}

  private get db() {
    return this.svc.db;
  }

  async command(room: RoomRow, role: "host" | "player", cmd: GameCommand): Promise<GameOutcome> {
    const state = stateOf(room);
    const now = Date.now();
    let action: WhoWroteAction;
    switch (cmd.action) {
      case "start": {
        if (role !== "host") return fail("not_host");
        const seats = (await this.svc.seats(room.id)).map((s) => s.id);
        if (seats.length < MIN_PLAYERS) return fail("need_players");
        const prompts = await this.prompts(room.mood ?? "family", room.locale);
        if (prompts.length === 0) return fail("no_questions");
        const { data: game, error } = await this.db
          .from("games")
          .insert({ room_id: room.id, type: "who_wrote", settings: { sets: Math.min(SETS, prompts.length) } })
          .select("id")
          .single<{ id: string }>();
        if (error) throw error;
        action = { type: "start", gameId: game.id, players: seats, prompts, rng: seededRng(randomInt(0, 2 ** 31)), now };
        break;
      }
      case "advance": {
        if (role !== "host") return fail("not_host");
        const joined = state.phase === "reveal" ? (await this.svc.seats(room.id)).map((s) => s.id).filter((id) => !state.players.includes(id)) : [];
        action = { type: "advance", now, joined };
        break;
      }
      case "timeup":
        if (cmd.index !== state.stage || (state.phase !== "write_open" && state.phase !== "guess_open")) return { ok: true, game: await this.view(room) };
        if (!phaseTimeUp(state, now)) return fail("too_early");
        return this.close(room, state, true);
      case "lobby":
        if (role !== "host") return fail("not_host");
        action = { type: "lobby" };
        break;
      default:
        return fail("bad_request");
    }
    return this.apply(room, state, action);
  }

  private async apply(room: RoomRow, state: WhoWroteState, action: WhoWroteAction): Promise<GameOutcome> {
    const result = whoWroteReducer(state, action);
    if (!result.ok) return fail(result.error);
    const next = result.state;
    if (next.phase === "final" && state.phase !== "final") return this.finish(room, next);
    const status = action.type === "start" ? "playing" : action.type === "lobby" ? "lobby" : undefined;
    if (!(await this.svc.commit(room, next, status))) return fail("conflict");
    if (action.type === "start") void logEvent("game_started", { type: "who_wrote", players: next.players.length }, { profileId: this.svc.userId, roomId: room.id });
    if (action.type === "lobby") void logEvent("play_again_clicked", { type: "who_wrote" }, { profileId: this.svc.userId, roomId: room.id });
    const out = await this.publish({ ...room, state_version: room.state_version + 1 }, next);
    await this.tellAuthor(room.code, state, next);
    return out;
  }

  /** A phone writes its answer, guesses the author (or keeps its own card), or skips its own card. */
  async act(room: RoomRow, input: WhoWroteRequest): Promise<GameOutcome> {
    const state = stateOf(room);
    if (!state.gameId || state.phase === "lobby" || state.phase === "final") return fail("not_playing");
    if (input.stage !== state.stage) return fail("stale_round");
    const seat = await this.mySeat(room.id);
    if (!seat || !state.players.includes(seat)) return fail("not_member");

    if (input.action === "veto") {
      if (currentCard(state)?.author !== seat) return fail("not_author");
      return this.apply(room, state, { type: "veto", seatId: seat, now: Date.now() });
    }
    if (phaseTimeUp(state, Date.now())) return fail("time_up");

    if (input.action === "write") {
      if (state.phase !== "write_open") return fail("wrong_phase");
      const check = checkEntry(state, seat, input.text);
      if (check === "too_long") return fail("too_long");
      if (check !== "ok") return fail("bad_request");
      if (filterText(input.text.trim()).flagged) return fail("flagged");
      const { error } = await this.db.from("who_wrote_entries").insert({ game_id: state.gameId, round: state.set, seat_id: seat, text: input.text.trim() });
      if (error) {
        if (error.code === "23505") return fail("already_written");
        throw error;
      }
      if (everyoneWrote(state, await this.entries(state))) {
        const r = await this.close(room, state, false);
        if (r.ok) return r;
      }
    } else {
      if (state.phase !== "guess_open") return fail("wrong_phase");
      if (!validGuess(state, seat, input.target)) return fail(input.target === seat ? "self_vote" : "bad_target");
      const { error } = await this.db.from("who_wrote_guesses").insert({ game_id: state.gameId, stage: state.stage, seat_id: seat, target: input.target });
      if (error) {
        if (error.code === "23505") return fail("already_voted");
        throw error;
      }
      if (everyoneGuessed(state, await this.guesses(state))) {
        const r = await this.close(room, state, false);
        if (r.ok) return r;
      }
    }
    await this.svc.send(room.code, { v: 1, type: "answered", index: state.stage, seatId: seat });
    return { ok: true, game: await this.toView(state) };
  }

  /** Ends the writing (deals the cards) or the guessing (scores the card). */
  private async close(room: RoomRow, state: WhoWroteState, force: boolean): Promise<GameOutcome> {
    const now = Date.now();
    const action: WhoWroteAction =
      state.phase === "write_open"
        ? { type: "close_write", stage: state.stage, entries: await this.entries(state), rng: seededRng(randomInt(0, 2 ** 31)), now, force }
        : { type: "close_guess", stage: state.stage, guesses: await this.guesses(state), now, force };
    const result = whoWroteReducer(state, action);
    if (!result.ok) return result.error === "too_early" ? fail("too_early") : { ok: true, game: await this.view(room) };
    if (result.state.phase === "final") return this.finish(room, result.state);
    if (!(await this.svc.commit(room, result.state))) {
      const fresh = await this.svc.load(room.code);
      return { ok: true, game: await this.view(fresh!) };
    }
    const out = await this.publish({ ...room, state_version: room.state_version + 1 }, result.state);
    await this.tellAuthor(room.code, state, result.state);
    return out;
  }

  /** When a new card comes up, its author learns (privately) that it's theirs, so their phone offers "keep" and "skip". */
  private async tellAuthor(code: string, before: WhoWroteState, after: WhoWroteState) {
    if (after.phase !== "guess_open" || after.stage === before.stage) return;
    const author = currentCard(after)?.author;
    if (!author) return;
    const secret = await this.secretFor(after, author);
    if (secret) await this.svc.sendSecret(code, author, secret);
  }

  private async finish(room: RoomRow, state: WhoWroteState): Promise<GameOutcome> {
    const standings = whoWroteFinal(state);
    const scores = await this.svc.scoreRows(standings, whoWroteBadges(state));
    // Only the scores stay: the answers are dropped from the stored state and the tables.
    const stored: WhoWroteState = { ...state, cards: [], lastResult: null, results: state.results.map((r) => ({ ...r, text: "" })) };
    const { data: ok, error } = await this.db.rpc("room_game_finish", { p_room: room.id, p_version: room.state_version, p_state: stored, p_game: state.gameId, p_scores: scores });
    if (error) throw error;
    if (ok !== true) return fail("conflict");
    await Promise.all([this.db.from("who_wrote_entries").delete().eq("game_id", state.gameId!), this.db.from("who_wrote_guesses").delete().eq("game_id", state.gameId!)]);
    void logEvent(
      "game_finished",
      { type: "who_wrote", duration_sec: Math.round((Date.now() - state.gameStartedAt) / 1000), cards: state.results.length, players: scores.length },
      { profileId: this.svc.userId, roomId: room.id },
    );
    return this.publish({ ...room, state_version: room.state_version + 1 }, stored);
  }

  async remove(room: RoomRow, seatId: string) {
    const state = stateOf(room);
    const result = whoWroteReducer(state, { type: "remove", seatId });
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

  private async secretFor(state: WhoWroteState, seat: string): Promise<SecretView | null> {
    if (state.phase !== "write_open" && state.phase !== "guess_open" && state.phase !== "reveal") return null;
    const text = (await this.entries(state))[seat] ?? null;
    const guess = state.phase === "guess_open" ? ((await this.guesses(state))[seat] ?? null) : null;
    return { kind: "who_wrote_mine", stage: state.stage, text, mine: currentCard(state)?.author === seat, guess };
  }

  // ------------------------------------------------------------- data

  private async prompts(mood: RoomMood, locale?: ContentLocale): Promise<WhoWrotePrompt[]> {
    const moods = MOOD_ORDER.slice(0, MOOD_ORDER.indexOf(mood) + 1);
    const { data } = await this.db.from("prompts").select("id, lang, text").eq("status", "approved").in("lang", langsFor(locale)).in("mood_min", moods);
    return preferLang((data ?? []) as (WhoWrotePrompt & { lang: string })[], locale, 2).map(({ id, text }) => ({ id, text }));
  }

  private async entries(state: WhoWroteState): Promise<Record<string, string>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("who_wrote_entries").select("seat_id, text").eq("game_id", state.gameId).eq("round", state.set);
    return Object.fromEntries((data ?? []).map((r) => [r.seat_id as string, r.text as string]));
  }

  private async guesses(state: WhoWroteState): Promise<Record<string, string>> {
    if (!state.gameId) return {};
    const { data } = await this.db.from("who_wrote_guesses").select("seat_id, target").eq("game_id", state.gameId).eq("stage", state.stage);
    return Object.fromEntries((data ?? []).map((r) => [r.seat_id as string, r.target as string]));
  }

  private async mySeat(roomId: string): Promise<string | null> {
    const { data } = await this.db.from("room_players").select("id").eq("room_id", roomId).eq("profile_id", this.svc.userId).is("removed_at", null).maybeSingle<{ id: string }>();
    return data?.id ?? null;
  }

  // ------------------------------------------------------------- views

  private async publish(room: RoomRow, state: WhoWroteState): Promise<GameOutcome> {
    const game = await this.toView(state);
    await this.svc.send(room.code, { v: 1, type: "state", game });
    return { ok: true, game };
  }

  async view(room: RoomRow): Promise<WhoWrotePublicView> {
    return this.toView(stateOf(room));
  }

  private async toView(state: WhoWroteState): Promise<WhoWrotePublicView> {
    const playing = state.phase === "write_open" || state.phase === "guess_open" || state.phase === "reveal";
    const res = state.phase === "reveal" ? state.lastResult : null;
    const card = currentCard(state);
    const hidden = !!res?.vetoed;
    return {
      v: 1,
      kind: "who_wrote",
      phase: state.phase,
      stage: state.stage,
      set: state.set,
      sets: state.prompts.length,
      card: state.card,
      cards: state.cards.length,
      writeSeconds: WRITE_SECONDS,
      guessSeconds: GUESS_SECONDS,
      startedAt: state.startedAt,
      players: state.players,
      prompt: playing ? (currentPrompt(state)?.text ?? null) : null,
      written: state.phase === "write_open" ? Object.keys(await this.entries(state)) : [],
      answer: card && !hidden ? card.text : null,
      done: state.phase === "guess_open" ? Object.keys(await this.guesses(state)) : [],
      scores: state.scores,
      result: res
        ? {
            vetoed: res.vetoed,
            author: hidden ? null : res.author,
            guesses: res.vetoed === "before" ? {} : res.guesses,
            correct: res.vetoed === "before" ? [] : res.correct,
            fooled: res.vetoed ? 0 : res.fooled,
            points: res.vetoed === "before" ? {} : res.points,
          }
        : null,
      final: state.phase === "final" ? { standings: whoWroteFinal(state), pokerFace: pokerFace(state) } : null,
      serverNow: Date.now(),
    };
  }
}
