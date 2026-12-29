import "server-only";
import { langsFor, preferLang } from "@/lib/content/lang";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createNameAllState, guess, isOver, maxNameAllPoints, nameAllPoints, type NameAllItem, type NameAllList, type NameAllState } from "@/lib/game/nameAll";
import { xpFor } from "@/lib/game/scoring";
import type { NameAllRequest, NameAllResponse, NameAllSummary, NameAllView } from "@/lib/nameAll/api";
import { logEvent } from "./events";
import { finishSoloGame } from "./soloFinish";
import { soloExtraBadges } from "@/lib/game/badges";

type Stored = NameAllState & { summary?: NameAllSummary };
type GameRow = { id: string; version: number; progress: Stored; ended_at: string | null };
type ListRow = { id: string; title: string; seconds: number; items: NameAllItem[] };

/** Server side of "Name them all". The items never leave the server until they're found or the game ends. */
export class NameAllService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
    private now: () => number = Date.now,
    private receivedAt: number = Date.now(),
  ) {}

  async handle(req: NameAllRequest): Promise<NameAllResponse> {
    switch (req.action) {
      case "start":
        return this.start(req.again ?? false, req.locale);
      case "state": {
        const g = await this.game(req.gameId);
        if (!g) return { ok: false, error: "not_found" };
        // A game whose time ran out while nobody was looking finishes on the next read.
        if (g.progress.phase === "playing" && isOver(g.progress, this.now())) return { ok: true, game: await this.finishAndView(g) };
        return { ok: true, game: await this.view(g) };
      }
      case "guess":
        return this.guess(req.gameId, req.text);
      case "finish": {
        const g = await this.game(req.gameId);
        if (!g) return { ok: false, error: "not_found" };
        if (g.progress.phase === "finished") return { ok: true, game: await this.view(g) };
        if (!isOver(g.progress, this.now() + 2000)) return { ok: false, error: "too_early" };
        return { ok: true, game: await this.finishAndView(g) };
      }
    }
  }

  private async start(again: boolean, locale?: "ar" | "en"): Promise<NameAllResponse> {
    const { data: rows } = await this.db.from("name_lists").select("id, lang, title, seconds, items").eq("status", "approved").in("lang", langsFor(locale));
    const lists = preferLang((rows ?? []) as (ListRow & { lang: string })[], locale);
    if (!lists.length) return { ok: false, error: "no_lists" };
    // Prefer a list this player hasn't played in the last 30 days.
    const since = new Date(this.now() - 30 * 86_400_000).toISOString();
    const { data: recent } = await this.db.from("games").select("settings").eq("profile_id", this.userId).eq("type", "name_all").gte("started_at", since);
    const played = new Set((recent ?? []).map((g: { settings: { listId?: string } }) => g.settings?.listId));
    const fresh = (lists as ListRow[]).filter((l) => !played.has(l.id));
    const pool = fresh.length ? fresh : (lists as ListRow[]);
    const list = pool[randomInt(0, pool.length)];
    const state = createNameAllState(list as NameAllList, this.now());
    const { data: g, error } = await this.db
      .from("games")
      .insert({ profile_id: this.userId, type: "name_all", settings: { listId: list.id }, progress: state })
      .select("id, version, progress, ended_at")
      .single<GameRow>();
    if (error) throw error;
    void logEvent("game_started", { type: "name_all", list: list.id }, { profileId: this.userId });
    if (again) void logEvent("play_again_clicked", { type: "name_all" }, { profileId: this.userId });
    return { ok: true, game: this.toView(g, list) };
  }

  private async guess(gameId: string, text: string): Promise<NameAllResponse> {
    // Two tries: a quick second guess can race the first one's commit.
    for (let attempt = 0; attempt < 3; attempt++) {
      const g = await this.game(gameId);
      if (!g) return { ok: false, error: "not_found" };
      const list = await this.list(g.progress.listId);
      if (g.progress.phase === "finished") return { ok: true, game: this.toView(g, list), match: "late" };
      const r = guess(g.progress, list.items, text, this.receivedAt);
      if (r.match === "late") return { ok: true, game: await this.finishAndView(g), match: "late" };
      if (r.match.kind !== "found") return { ok: true, game: this.toView(g, list), match: r.match.kind };
      const committed = await this.commit(g, r.state);
      if (!committed) continue;
      const next = { ...g, version: g.version + 1, progress: r.state as Stored };
      if (isOver(r.state, this.now())) return { ok: true, game: await this.finishAndView(next), match: "found" };
      return { ok: true, game: this.toView(next, list), match: "found" };
    }
    return { ok: false, error: "server_error" };
  }

  private async finishAndView(g: GameRow): Promise<NameAllView> {
    const list = await this.list(g.progress.listId);
    const s = g.progress;
    const points = nameAllPoints(s.found.length, s.total);
    const xp = xpFor(points);
    const finished = await finishSoloGame(this.db, this.userId, g, this.now(), (ctx) => {
      const badges: string[] = [...(ctx.isFirstGame ? ["first_round"] : []), ...soloExtraBadges({ allFound: s.found.length >= s.total, freezesUsed: ctx.freezesUsed })];
      const summary: NameAllSummary = {
        points,
        found: s.found.length,
        total: s.total,
        allFound: s.found.length >= s.total,
        xp,
        badges,
        missed: list.items.filter((_, i) => !s.found.includes(i)).map((it) => it.name),
        dayStreak: ctx.dayStreak,
        freezesUsed: ctx.freezesUsed,
      };
      return { progress: { ...s, phase: "finished", summary } as Stored, points, xp, badges };
    });
    if (finished) {
      void logEvent("game_finished", { type: "name_all", list: s.listId, points, found: s.found.length, total: s.total, guesses: s.guesses }, { profileId: this.userId });
      return this.toView({ ...g, version: g.version + 1, progress: finished }, list);
    }
    // Someone else (another tab) finished it first.
    const fresh = await this.game(g.id);
    return this.toView(fresh ?? g, list);
  }

  private async commit(g: GameRow, state: NameAllState): Promise<boolean> {
    const { data, error } = await this.db.rpc("solo_commit", { p_game: g.id, p_version: g.version, p_progress: state, p_answer: null });
    if (error) throw error;
    return data === true;
  }

  private async game(id: string): Promise<GameRow | null> {
    const { data } = await this.db.from("games").select("id, version, progress, ended_at").eq("id", id).eq("profile_id", this.userId).eq("type", "name_all").maybeSingle<GameRow>();
    return data ?? null;
  }

  private async list(id: string): Promise<ListRow> {
    const { data, error } = await this.db.from("name_lists").select("id, title, seconds, items").eq("id", id).single<ListRow>();
    if (error || !data) throw error ?? new Error(`list ${id} missing`);
    return data;
  }

  private async view(g: GameRow): Promise<NameAllView> {
    return this.toView(g, await this.list(g.progress.listId));
  }

  private toView(g: GameRow, list: ListRow): NameAllView {
    const s = g.progress;
    return {
      gameId: g.id,
      phase: s.phase,
      title: list.title,
      total: s.total,
      seconds: s.seconds,
      startedAt: s.startedAt,
      serverNow: this.now(),
      maxPoints: maxNameAllPoints(s.total),
      found: s.found.map((i) => list.items[i].name),
      summary: s.summary ?? null,
    };
  }
}
