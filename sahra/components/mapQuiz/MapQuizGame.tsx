"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { CountUp } from "@/components/fx/CountUp";
import { Button, ButtonLink, SpeechBubble } from "@/components/ui";
import { ALL_BONUS, QUESTION_SECONDS, RIGHT_POINTS, SECOND_POINTS } from "@/lib/game/mapQuiz";
import { formatNumber } from "@/lib/i18n/digits";
import type { MapChoice, MapQuizErrorCode, MapQuizRequest, MapQuizResponse, MapQuizView } from "@/lib/mapQuiz/api";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { playSound } from "@/lib/sound";
import { ensureGuestSession } from "@/lib/supabase/session";

const STORAGE_KEY = "sahra:map-quiz";
const INK = "#2B1B17";
type GameResponse = { ok: true; game: MapQuizView } | { ok: false; error: MapQuizErrorCode };

async function call(req: Exclude<MapQuizRequest, { action: "maps" }>): Promise<GameResponse> {
  const r = await post(req);
  return r.ok && !("game" in r) ? { ok: false, error: "server_error" } : (r as GameResponse);
}
async function post(req: MapQuizRequest): Promise<MapQuizResponse> {
  const session = await ensureGuestSession();
  if (session.status === "unconfigured") return { ok: false, error: "unconfigured" };
  try {
    const res = await fetch("/api/map-quiz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
    return (await res.json()) as MapQuizResponse;
  } catch {
    return { ok: false, error: "server_error" };
  }
}
const store = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(STORAGE_KEY, id);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // private mode: resume just won't work
  }
};

function MapBoard({ game, onPick, disabled }: { game: MapQuizView; onPick: (i: number) => void; disabled: boolean }) {
  const t = useTranslations("mapQuiz");
  const locale = useLocale();
  const last = game.phase === "reveal" ? game.last : null;
  const fill = (i: number) => (last ? (i === last.target ? "#12A6A0" : i === last.picked ? "#E8412C" : "#FFFFFF") : "#FFFFFF");
  const button = (i: number) => ({
    role: "button" as const,
    tabIndex: disabled ? -1 : 0,
    "aria-label": t("regionLabel", { n: formatNumber(i + 1, locale) }),
    "aria-disabled": disabled,
    "data-testid": `map-region-${i}`,
    onClick: () => !disabled && onPick(i),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!disabled && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        onPick(i);
      }
    },
    className: disabled ? "" : "cursor-pointer outline-none hover:fill-sunflower focus-visible:fill-sunflower",
  });
  const R = game.tapR;
  const callouts = game.shapes.flatMap((s, i) => (s.small && s.tx !== undefined && s.ty !== undefined ? [{ i, x: s.tx, y: s.ty }] : []));
  const shown = last ? (callouts.find((c) => c.i === last.target) ?? null) : null;
  const target = last ? (shown ? { cx: shown.x, cy: shown.y - R + 12 } : game.shapes[last.target]) : null;
  // Fit the map and every tap target, with room for the "here" label.
  const pad = 20;
  const x0 = Math.min(0, ...callouts.map((c) => c.x - R)) - pad;
  const y0 = Math.min(0, ...callouts.map((c) => c.y - R)) - pad - (last ? 36 : 0);
  const x1 = Math.max(game.width, ...callouts.map((c) => c.x + R)) + pad;
  const y1 = Math.max(game.height, ...callouts.map((c) => c.y + R)) + pad;
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} className="w-full touch-manipulation select-none" role="group" aria-label={t("mapLabel", { title: game.title })} data-testid="map-board">
      {game.shapes.map((s, i) => (
        <path key={i} d={s.path} fill={fill(i)} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" {...button(i)} />
      ))}
      {/* Small regions also get a big round tap target in the empty top corner, with a line to the region. */}
      {callouts.map(({ i, x, y }) => (
        <g key={`c${i}`}>
          <path d={`M${x} ${y}L${game.shapes[i].cx} ${game.shapes[i].cy}`} stroke={INK} strokeWidth={2.5} strokeDasharray="6 4" aria-hidden="true" />
          <circle cx={game.shapes[i].cx} cy={game.shapes[i].cy} r={5} fill={INK} aria-hidden="true" />
          <circle cx={x} cy={y} r={R} fill={fill(i)} stroke={INK} strokeWidth={3} {...button(i)} data-testid={`map-dot-${i}`} />
        </g>
      ))}
      {target && (
        <g aria-hidden="true">
          <circle cx={target.cx} cy={target.cy} r={9} fill={INK} />
          <rect x={target.cx - 34} y={target.cy - 48} width={68} height={30} rx={12} fill={INK} />
          <text x={target.cx} y={target.cy - 27} textAnchor="middle" fontSize={20} fontWeight={700} fill="#FFF4DE">
            {t("here")}
          </text>
        </g>
      )}
    </svg>
  );
}

/** Map quiz: rules → tap the named region → results. The server checks and times every tap. */
export function MapQuizGame() {
  const t = useTranslations("mapQuiz");
  const tr = useTranslations("results");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [view, setView] = useState<MapQuizView | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTarget, setLastTarget] = useState<string | null>(null);
  const [maps, setMaps] = useState<MapChoice[] | null>(null);
  const [mapId, setMapId] = useState<string | null>(null);
  const lang = locale === "en" ? "en" : "ar";

  const apply = useCallback((v: MapQuizView) => {
    setOffset(v.serverNow - Date.now());
    setView(v);
    if (v.target) setLastTarget(v.target);
    store(v.summary ? null : v.gameId);
  }, []);

  useEffect(() => {
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(STORAGE_KEY);
    } catch {
      id = null;
    }
    if (!id) return;
    let alive = true;
    void call({ action: "state", gameId: id }).then((r) => {
      if (!alive) return;
      if (r.ok) apply(r.game);
      else store(null);
    });
    return () => {
      alive = false;
    };
  }, [apply]);

  useEffect(() => {
    let alive = true;
    void post({ action: "maps", locale: lang }).then((r) => {
      if (alive && r.ok && "maps" in r) setMaps(r.maps);
    });
    return () => {
      alive = false;
    };
  }, [lang]);

  const run = async (req: Exclude<MapQuizRequest, { action: "maps" }>) => {
    setBusy(true);
    setError(null);
    const r = await call(req);
    setBusy(false);
    if (r.ok) apply(r.game);
    else setError(r.error === "no_maps" ? t("noMaps") : t("error"));
    return r;
  };

  const asking = view?.phase === "question";
  const seconds = useQuestionCountdown(view?.startedAt ?? null, offset, !!asking, () => {
    if (view) void run({ action: "answer", gameId: view.gameId, index: view.index, pick: null });
  }, view?.seconds ?? QUESTION_SECONDS);
  useEffect(() => {
    if (asking && seconds > 0 && seconds <= 3) playSound("tick");
  }, [seconds, asking]);

  const pick = async (i: number) => {
    if (!view || busy || view.phase !== "question") return;
    const r = await run({ action: "answer", gameId: view.gameId, index: view.index, pick: i });
    if (r.ok && r.game.last) playSound(r.game.last.correct ? "correct" : "wrong");
  };

  // ---------------------------------------------------------------- results
  if (view?.summary) {
    const s = view.summary;
    return (
      <div className="flex flex-col gap-4" data-testid="map-results">
        <Confetti />
        <section className="flex flex-col items-center gap-1 rounded-[24px] chunky-card bg-chair p-5 text-ink">
          <span className="font-bold">{view.title}</span>
          <CountUp value={s.points} className="display-text text-7xl" testId="map-score" />
          <span className="font-bold" data-testid="map-correct">
            {t("correctOf", { correct: fmt(s.correct), total: fmt(s.total) })}
          </span>
        </section>
        {s.allRight && (
          <p className="anim-pop self-start rounded-full ink-border bg-sunflower px-4 py-1 font-bold" data-testid="map-all">
            {t("allRight", { bonus: fmt(ALL_BONUS) })}
          </p>
        )}
        <p className="font-bold">{t("xp", { xp: fmt(s.xp) })}</p>
        {s.dayStreak > 0 && <p className="font-semibold">{tr("dayStreak", { days: fmt(s.dayStreak) })}</p>}
        {s.freezesUsed > 0 && (
          <p className="self-start rounded-full ink-border bg-chair px-4 py-1 font-bold text-ink" data-testid="freeze-used">
            {tr("freezeUsed", { count: s.freezesUsed, countText: fmt(s.freezesUsed) })}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Button tone="sunflower" size="xl" block onClick={() => void run({ action: "start", again: true, locale: lang, mapId: view.mapId })} disabled={busy} data-testid="map-again">
            {tr("again")}
          </Button>
          <ButtonLink href="/play/solo" tone="paper" size="lg" block>
            {t("back")}
          </ButtonLink>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- playing
  if (view && view.phase !== "finished") {
    const last = view.phase === "reveal" ? view.last : null;
    const name = view.target ?? lastTarget ?? "";
    return (
      <div className="flex flex-col gap-3" data-testid="map-game" data-phase={view.phase}>
        <div className="flex items-center justify-between gap-3">
          <Chip>{t("questionOf", { n: fmt(view.index + 1), total: fmt(view.total) })}</Chip>
          <span className="font-bold" data-testid="map-running">
            {t("score", { points: fmt(view.score) })}
          </span>
          {asking && (
            <Chip tone={seconds <= 3 ? "tomato" : "sunflower"} size="lg">
              {t("seconds", { s: fmt(seconds) })}
            </Chip>
          )}
        </div>
        <h2 className="display-text text-3xl" data-testid="map-target">
          {t("where", { name })}
        </h2>
        <MapBoard game={view} onPick={(i) => void pick(i)} disabled={!asking || busy} />
        <p
          role="status"
          aria-live="polite"
          className={last ? `anim-pop rounded-[14px] ink-border p-3 text-lg font-bold ${last.correct ? "bg-chair" : "bg-paper"}` : "sr-only"}
          data-testid="map-feedback"
          data-correct={last ? String(last.correct) : undefined}
        >
          {last ? (last.correct ? t("right", { points: fmt(last.points) }) : last.picked === null ? t("timeout", { name }) : t("wrong", { name })) : ""}
        </p>
        {last && (
          <Button tone="sunflower" size="xl" block onClick={() => void run({ action: "next", gameId: view.gameId })} disabled={busy} data-testid="map-next">
            {view.index + 1 >= view.total ? t("results") : t("next")}
          </Button>
        )}
        {error && (
          <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold">
            {error}
          </p>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- intro (server-rendered text)
  return (
    <div className="flex flex-col gap-4" data-testid="map-intro">
      <div className="flex items-end gap-3">
        <Kassa mood="cheeky" size={96} />
        <SpeechBubble>{t("intro")}</SpeechBubble>
      </div>
      <ul className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4">
        <li>{t("ruleRight", { max: fmt(RIGHT_POINTS + SECOND_POINTS * QUESTION_SECONDS) })}</li>
        <li>{t("ruleWrong")}</li>
        <li>{t("ruleAll", { bonus: fmt(ALL_BONUS) })}</li>
      </ul>
      {error && (
        <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold" data-testid="map-error">
          {error}
        </p>
      )}
      {maps && maps.length > 1 && (
        <fieldset className="flex flex-col gap-2" data-testid="map-choices">
          <legend className="mb-2 font-bold">{t("pick")}</legend>
          {maps.map((m) => {
            const on = (mapId ?? maps[0].id) === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => setMapId(m.id)}
                className={`chunky flex min-h-14 items-center justify-between gap-3 rounded-[18px] px-4 py-2 text-start font-bold ${on ? "ink-border-thick bg-sunflower" : "ink-border bg-paper"}`}
                data-testid={`map-choice-${m.id}`}
              >
                <span>{m.title}</span>
                <span className="text-sm font-semibold">{t("places", { count: m.regions, countText: fmt(m.regions) })}</span>
              </button>
            );
          })}
        </fieldset>
      )}
      <Button tone="sunflower" size="xl" block onClick={() => void run({ action: "start", locale: lang, mapId: maps && maps.length > 1 ? (mapId ?? maps[0].id) : undefined })} disabled={busy} data-testid="map-start">
        {t("start")}
      </Button>
    </div>
  );
}
