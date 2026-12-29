"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { CountUp } from "@/components/fx/CountUp";
import { Button, ButtonLink, SpeechBubble } from "@/components/ui";
import { ALL_BONUS, FIND_POINTS } from "@/lib/game/nameAll";
import { formatNumber } from "@/lib/i18n/digits";
import type { NameAllRequest, NameAllResponse, NameAllView } from "@/lib/nameAll/api";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { playSound } from "@/lib/sound";
import { ensureGuestSession } from "@/lib/supabase/session";

const STORAGE_KEY = "sahra:name-all";
type Feedback = { kind: "found" | "already" | "miss"; text: string; n: number } | null;

async function call(req: NameAllRequest): Promise<NameAllResponse | { ok: false; error: string }> {
  const session = await ensureGuestSession();
  if (session.status === "unconfigured") return { ok: false, error: "unconfigured" };
  try {
    const res = await fetch("/api/name-all", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
    return (await res.json()) as NameAllResponse;
  } catch {
    return { ok: false, error: "network" };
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

/** "Name them all": rules → timed list → results. The server checks every name and the timer. */
export function NameAllGame() {
  const t = useTranslations("nameAll");
  const tr = useTranslations("results");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [view, setView] = useState<NameAllView | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const input = useRef<HTMLInputElement>(null);

  const apply = useCallback((v: NameAllView) => {
    setOffset(v.serverNow - Date.now());
    setView(v);
    store(v.phase === "finished" ? null : v.gameId);
  }, []);

  // Resume a game after a refresh (or show its results if the time ran out meanwhile).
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
      // A game that ran out while the page was away shows its results.
      if (r.ok) apply(r.game);
      else store(null);
    });
    return () => {
      alive = false;
    };
  }, [apply]);

  const start = async (again = false) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    const r = await call({ action: "start", again, locale: locale === "en" ? "en" : "ar" });
    setBusy(false);
    if (r.ok) {
      apply(r.game);
      setTimeout(() => input.current?.focus(), 50);
    } else setError(r.error === "no_lists" ? t("noLists") : t("error"));
  };

  const playing = view?.phase === "playing";
  const seconds = useQuestionCountdown(view?.startedAt ?? null, offset, !!playing, () => {
    if (!view) return;
    void call({ action: "finish", gameId: view.gameId }).then((r) => r.ok && apply(r.game));
  }, view?.seconds ?? 60);
  useEffect(() => {
    if (playing && seconds > 0 && seconds <= 5) playSound("tick");
  }, [seconds, playing]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !view || busy) return;
    setDraft("");
    input.current?.focus();
    const r = await call({ action: "guess", gameId: view.gameId, text });
    if (!r.ok) return setError(t("error"));
    apply(r.game);
    if (r.match === "found") {
      playSound("correct");
      setFeedback((f) => ({ kind: "found", text: t("found", { name: r.game.found[r.game.found.length - 1] ?? text }), n: (f?.n ?? 0) + 1 }));
    } else if (r.match === "already") setFeedback((f) => ({ kind: "already", text: t("already", { name: text }), n: (f?.n ?? 0) + 1 }));
    else if (r.match === "miss") {
      playSound("wrong");
      setFeedback((f) => ({ kind: "miss", text: t("miss", { name: text }), n: (f?.n ?? 0) + 1 }));
    }
  };

  // ---------------------------------------------------------------- results
  if (view?.phase === "finished" && view.summary) {
    const s = view.summary;
    return (
      <div className="flex flex-col gap-4" data-testid="name-all-results">
        <Confetti />
        <section className="flex flex-col items-center gap-1 rounded-[24px] chunky-card bg-tomato p-5 text-cream">
          <span className="font-bold">{view.title}</span>
          <CountUp value={s.points} className="display-text text-7xl" testId="name-all-score" />
          <span className="font-bold" data-testid="name-all-count">
            {t("foundOf", { found: fmt(s.found), total: fmt(s.total) })}
          </span>
        </section>
        {s.allFound && (
          <p className="anim-pop self-start rounded-full ink-border bg-sunflower px-4 py-1 font-bold" data-testid="name-all-all">
            {t("allFound", { bonus: fmt(ALL_BONUS) })}
          </p>
        )}
        <p className="font-bold">{t("xp", { xp: fmt(s.xp) })}</p>
        {s.dayStreak > 0 && <p className="font-semibold">{tr("dayStreak", { days: fmt(s.dayStreak) })}</p>}
        {s.freezesUsed > 0 && (
          <p className="self-start rounded-full ink-border bg-chair px-4 py-1 font-bold text-ink" data-testid="freeze-used">
            {tr("freezeUsed", { count: s.freezesUsed, countText: fmt(s.freezesUsed) })}
          </p>
        )}
        <section aria-labelledby="found-h" className="flex flex-col gap-2">
          <h2 id="found-h" className="display-text text-xl">
            {t("youFound")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {view.found.map((n) => (
              <li key={n}>
                <Chip tone="chair">{n}</Chip>
              </li>
            ))}
            {view.found.length === 0 && <li className="text-muted">{t("noneFound")}</li>}
          </ul>
        </section>
        {s.missed.length > 0 && (
          <section aria-labelledby="missed-h" className="flex flex-col gap-2" data-testid="name-all-missed">
            <h2 id="missed-h" className="display-text text-xl">
              {t("missed")}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {s.missed.map((n) => (
                <li key={n} className="rounded-full border-2 border-dashed border-ink bg-paper px-3 py-1 text-sm">
                  {n}
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex flex-col gap-2">
          <Button tone="sunflower" size="xl" block onClick={() => void start(true)} disabled={busy} data-testid="name-all-again">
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
  if (view && playing) {
    const left = view.total - view.found.length;
    return (
      <div className="flex flex-col gap-4" data-testid="name-all-game">
        <div className="flex items-center justify-between gap-3">
          <h2 className="display-text text-2xl leading-tight" data-testid="name-all-title">
            {view.title}
          </h2>
          <Chip tone={seconds <= 10 ? "tomato" : "sunflower"} size="lg">
            {t("seconds", { s: fmt(seconds) })}
          </Chip>
        </div>
        <p className="font-bold" data-testid="name-all-progress">
          {t("foundOf", { found: fmt(view.found.length), total: fmt(view.total) })}
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="sr-only" htmlFor="name-all-input">
            {t("inputLabel")}
          </label>
          <input
            id="name-all-input"
            ref={input}
            value={draft}
            maxLength={40}
            onChange={(e) => setDraft(e.target.value)}
            dir="auto"
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="send"
            placeholder={t("inputLabel")}
            className="min-h-14 min-w-0 flex-1 rounded-[16px] ink-border bg-cream px-4 text-xl"
            data-testid="name-all-input"
          />
          <Button tone="sunflower" size="lg" type="submit" disabled={!draft.trim()} data-testid="name-all-send">
            {t("send")}
          </Button>
        </form>
        <p
          key={feedback?.n}
          role="status"
          aria-live="polite"
          className={feedback ? `rounded-[14px] ink-border p-3 font-bold ${feedback.kind === "found" ? "anim-pop bg-chair" : feedback.kind === "miss" ? "anim-shake bg-paper" : "bg-paper"}` : "sr-only"}
          data-testid="name-all-feedback"
          data-kind={feedback?.kind}
        >
          {feedback?.text}
        </p>
        <ul className="flex flex-wrap gap-2" aria-label={t("youFound")} data-testid="name-all-found">
          {view.found.map((n) => (
            <li key={n} className="anim-pop">
              <Chip tone="chair">{n}</Chip>
            </li>
          ))}
          {Array.from({ length: left }, (_, i) => (
            <li key={`e${i}`} aria-hidden="true" className="h-8 w-16 rounded-full border-2 border-dashed border-ink/50" />
          ))}
        </ul>
        {error && (
          <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold">
            {error}
          </p>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- intro (server-rendered text, paints at once)
  return (
    <div className="flex flex-col gap-4" data-testid="name-all-intro">
      <div className="flex items-end gap-3">
        <Kassa mood="cheeky" size={96} />
        <SpeechBubble>{t("intro")}</SpeechBubble>
      </div>
      <ul className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4">
        <li>{t("ruleFind", { points: fmt(FIND_POINTS) })}</li>
        <li>{t("ruleAll", { points: fmt(ALL_BONUS) })}</li>
        <li>{t("ruleWrong")}</li>
      </ul>
      {error && (
        <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold" data-testid="name-all-error">
          {error}
        </p>
      )}
      <Button tone="sunflower" size="xl" block onClick={() => void start()} disabled={busy} data-testid="name-all-start">
        {t("start")}
      </Button>
    </div>
  );
}
