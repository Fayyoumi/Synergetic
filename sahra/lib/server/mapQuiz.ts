import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mapQuizBadges } from "@/lib/game/badges";
import { answer, createMapQuizState, mapQuizPoints, maxMapQuizPoints, next, QUESTION_SECONDS, type MapQuizState, type MapSet } from "@/lib/game/mapQuiz";
import { seededRng } from "@/lib/game/round";
import { xpFor } from "@/lib/game/scoring";
import type { MapQuizRequest, MapQuizResponse, MapQuizSummary, MapQuizView } from "@/lib/mapQuiz/api";
import { logEvent } from "./events";
import { finishSoloGame } from "./soloFinish";

const MAP_COLS = "id, title, title_en, width, height, tap_r, regions";
type Stored = MapQuizState & { summary?: MapQuizSummary; locale?: "ar" | "en" };
type MapRow = MapSet & { title_en: string };
type GameRow = { id: string; version: number; progress: Stored; ended_at: string | null };

/** Server side of the map quiz. Every tap is checked and timed here. */
export class MapQuizService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
    private now: () => number = Date.now,
    private receivedAt: number = Date.now(),
  ) {}

  async handle(req: MapQuizRequest): Promise<MapQuizResponse> {
    if (req.action === "maps") return { ok: true, maps: await this.choices(req.locale) };
    if (req.action === "start") return this.start(req.again ?? false, req.mapId, req.locale);
    const g = await this.game(req.gameId);
    if (!g) return { ok: false, error: "not_found" };
    const map = await this.map(g.progress.mapId);
    if (req.action === "state") return { ok: true, game: this.toView(g, map) };
    if (req.action === "answer") {
      if (g.progress.phase !== "question" || req.index !== g.progress.index) return { ok: true, game: this.toView(g, map) };
      const r = answer(g.progress, req.index, req.pick, this.receivedAt);
      if (!r.ok) return { ok: false, error: r.error === "bad_pick" ? "bad_request" : "wrong_phase" };
      return this.commit(g, map, r.state, () =>
        void logEvent("question_answered", { mode: "map_quiz", correct: r.answer.correct, points: r.answer.points }, { profileId: this.userId }),
      );
    }
    const n = next(g.progress, this.now());
    if (!n) return { ok: true, game: this.toView(g, map) };
    if (n.phase === "finished") return { ok: true, game: await this.finish(g, map, n) };
    return this.commit(g, map, n);
  }

  private async choices(locale?: "ar" | "en") {
    const { data } = await this.db.from("map_sets").select("id, title, title_en, regions").eq("status", "approved").eq("lang", "ar").order("id");
    return ((data ?? []) as Pick<MapRow, "id" | "title" | "title_en" | "regions">[]).map((m) => ({ id: m.id, title: locale === "en" ? m.title_en : m.title, regions: m.regions.length }));
  }

  private async start(again: boolean, mapId?: string, locale?: "ar" | "en"): Promise<MapQuizResponse> {
    let q = this.db.from("map_sets").select(MAP_COLS).eq("status", "approved").eq("lang", "ar");
    if (mapId) q = q.eq("id", mapId);
    const { data: maps } = await q;
    if (!maps?.length) return { ok: false, error: "no_maps" };
    const map = (maps as MapRow[])[randomInt(0, maps.length)];
    const state: Stored = { ...createMapQuizState(map, seededRng(randomInt(0, 2 ** 31)), this.now()), ...(locale === "en" ? { locale } : {}) };
    const { data: g, error } = await this.db
      .from("games")
      .insert({ profile_id: this.userId, type: "map_quiz", settings: { mapId: map.id }, progress: state })
      .select("id, version, progress, ended_at")
      .single<GameRow>();
    if (error) throw error;
    void logEvent("game_started", { type: "map_quiz", map: map.id }, { profileId: this.userId });
    if (again) void logEvent("play_again_clicked", { type: "map_quiz" }, { profileId: this.userId });
    return { ok: true, game: this.toView(g, map) };
  }

  private async commit(g: GameRow, map: MapRow, state: MapQuizState, after?: () => void): Promise<MapQuizResponse> {
    const { data, error } = await this.db.rpc("solo_commit", { p_game: g.id, p_version: g.version, p_progress: state, p_answer: null });
    if (error) throw error;
    if (data !== true) {
      // A double tap or another tab got there first: show what's stored.
      const fresh = await this.game(g.id);
      return { ok: true, game: this.toView(fresh ?? g, map) };
    }
    after?.();
    return { ok: true, game: this.toView({ ...g, version: g.version + 1, progress: state }, map) };
  }

  private async finish(g: GameRow, map: MapRow, s: MapQuizState): Promise<MapQuizView> {
    const { points, correct, allRight } = mapQuizPoints(s);
    const xp = xpFor(points);
    const finished = await finishSoloGame(this.db, this.userId, g, this.now(), (ctx) => {
      const badges = mapQuizBadges({ allRight, isFirstGame: ctx.isFirstGame, freezesUsed: ctx.freezesUsed });
      const summary: MapQuizSummary = { points, correct, total: s.order.length, allRight, xp, badges, dayStreak: ctx.dayStreak, freezesUsed: ctx.freezesUsed };
      return { progress: { ...s, summary } as Stored, points, xp, badges };
    });
    if (finished) {
      void logEvent("game_finished", { type: "map_quiz", map: s.mapId, points, correct, total: s.order.length }, { profileId: this.userId });
      return this.toView({ ...g, version: g.version + 1, progress: finished }, map);
    }
    const fresh = await this.game(g.id);
    return this.toView(fresh ?? g, map);
  }

  private async game(id: string): Promise<GameRow | null> {
    const { data } = await this.db.from("games").select("id, version, progress, ended_at").eq("id", id).eq("profile_id", this.userId).eq("type", "map_quiz").maybeSingle<GameRow>();
    return data ?? null;
  }

  private async map(id: string): Promise<MapRow> {
    const { data, error } = await this.db.from("map_sets").select(MAP_COLS).eq("id", id).single<MapRow>();
    if (error || !data) throw error ?? new Error(`map ${id} missing`);
    return data;
  }

  private toView(g: GameRow, map: MapRow): MapQuizView {
    const s = g.progress;
    const en = s.locale === "en";
    const byId = new Map(map.regions.map((r) => [r.id, r]));
    const targetKey = s.phase === "finished" ? null : s.order[s.index];
    const last = s.phase === "reveal" ? (s.answers.at(-1) ?? null) : null;
    return {
      gameId: g.id,
      phase: s.phase,
      title: en ? map.title_en : map.title,
      width: map.width,
      height: map.height,
      shapes: s.keys.map((k) => {
        const r = byId.get(k)!;
        return { path: r.path, cx: r.cx, cy: r.cy, small: r.small, ...(r.small && r.tx !== undefined ? { tx: r.tx, ty: r.ty } : {}) };
      }),
      tapR: map.tap_r ?? 40,
      mapId: map.id,
      index: s.index,
      total: s.order.length,
      seconds: QUESTION_SECONDS,
      startedAt: s.startedAt,
      serverNow: this.now(),
      target: targetKey === null ? null : ((en ? byId.get(s.keys[targetKey])?.name_en : byId.get(s.keys[targetKey])?.name) ?? null),
      last,
      score: s.answers.reduce((n, a) => n + a.points, 0),
      maxPoints: maxMapQuizPoints(s.order.length),
      summary: s.summary ?? null,
    };
  }
}
