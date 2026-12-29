"use client";

import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Countdown } from "@/components/Countdown";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { ConnBadge } from "@/components/room/Presence";
import { Button, SpeechBubble } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import type { PresenceTracker } from "@/lib/realtime/presence";
import type { Seat } from "@/lib/rooms/api";
import type { KnowMePublicView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { playSound } from "@/lib/sound";

type Props = {
  game: KnowMePublicView;
  seats: Seat[];
  tracker: PresenceTracker;
  offset: number;
  busy: boolean;
  onCommand: (action: "advance" | "lobby") => void;
  onTimeUp: () => void;
  onEnd: () => void;
};

/** TV screen for "Do you know me?". The hot seat's answer appears only at the reveal. */
export function HostKnowMe({ game, seats, tracker, offset, busy, onCommand, onTimeUp, onEnd }: Props) {
  const t = useTranslations("knowMe");
  const th = useTranslations("host");
  const tr = useTranslations("trivia");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string | null) => seats.find((s) => s.id === id)?.name ?? "?";
  const seconds = useQuestionCountdown(game.startedAt, offset, game.phase === "answer_open", onTimeUp, game.answerSeconds);
  useEffect(() => {
    if (game.phase === "answer_open" && seconds > 0 && seconds <= 5) playSound("tick");
  }, [seconds, game.phase]);
  const revealKey = game.phase === "reveal" ? game.index : null;
  useEffect(() => {
    if (revealKey !== null) playSound("reveal");
  }, [revealKey]);

  if (game.phase === "final" && game.final) {
    return (
      <div className="flex flex-1 flex-col gap-6 px-10 pb-8" data-testid="host-knowme" data-phase="final">
        <Confetti />
        <div className="flex items-center gap-6">
          <Kassa mood="laughing" size={140} />
          <h2 className="display-text text-6xl">{t("finalTitle")}</h2>
        </div>
        <ol className="grid grid-cols-2 gap-3" data-testid="knowme-standings">
          {game.final.standings.map((s) => (
            <li key={s.seatId} className={`flex items-center justify-between rounded-[20px] ink-border px-5 py-3 text-3xl ${s.rank === 1 ? "bg-sunflower ink-border-thick" : "bg-paper"}`}>
              <span className="flex items-center gap-3">
                <span className="display-text">{fmt(s.rank)}</span>
                <span className="font-bold">{nameOf(s.seatId)}</span>
              </span>
              <span className="display-text">{fmt(s.points)}</span>
            </li>
          ))}
        </ol>
        {game.final.bestKnown && (
          <p className="text-3xl font-bold" data-testid="knowme-best">
            {t("bestKnown", { name: nameOf(game.final.bestKnown.seatId), count: game.final.bestKnown.correct, countText: fmt(game.final.bestKnown.correct) })}
          </p>
        )}
        <div className="mt-auto flex justify-end gap-4">
          <Button tone="paper" size="xl" onClick={onEnd} disabled={busy}>
            {th("end")}
          </Button>
          <Button tone="sunflower" size="xl" onClick={() => onCommand("lobby")} disabled={busy} data-testid="play-again">
            {tr("playAgain")}
          </Button>
        </div>
      </div>
    );
  }

  const res = game.phase === "reveal" ? game.result : null;
  const hotName = nameOf(game.hotSeat);
  const guessers = game.players.filter((p) => p !== game.hotSeat);
  const line = res
    ? res.answer === null
      ? t("noAnswer", { name: hotName })
      : res.correct.length === 0
        ? t("noneKnew", { name: hotName })
        : res.correct.length === guessers.length
          ? t("allKnew", { name: hotName })
          : t("someKnew", { count: res.correct.length, names: res.correct.map(nameOf).join(tr("listSeparator")), name: hotName })
    : null;
  const last = game.index >= game.total - 1;

  return (
    <div className="flex flex-1 flex-col gap-6 px-10 pb-8" data-testid="host-knowme" data-phase={game.phase}>
      <div className="flex items-center gap-5">
        {game.phase === "answer_open" && <Countdown seconds={seconds} total={game.answerSeconds} size={110} />}
        <Chip size="lg">{t("roundOf", { n: fmt(game.index + 1), total: fmt(game.total) })}</Chip>
        <span className="display-text rounded-full bg-tomato px-6 py-2 text-4xl text-cream" data-testid="knowme-hot">
          {t("hotSeat", { name: hotName })}
        </span>
      </div>

      <h2 className="display-text text-7xl leading-tight" data-testid="knowme-question">
        {game.question?.text}
      </h2>

      <ul className="grid grid-cols-2 gap-4">
        {game.question?.options.map((o, i) => {
          const isAnswer = res?.answer === i;
          const who = res ? Object.entries(res.guesses).filter(([, c]) => c === i).map(([s]) => nameOf(s)) : [];
          return (
            <li
              key={i}
              className={`flex flex-col gap-2 rounded-[24px] px-6 py-5 ${isAnswer ? "bg-chair ink-border-thick" : "bg-paper ink-border"} ${res && !isAnswer ? "opacity-70" : ""}`}
              data-testid={`knowme-tv-option-${i}`}
              data-answer={isAnswer ? "true" : undefined}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="display-text text-4xl">{o}</span>
                {isAnswer && <span className="rounded-full bg-ink px-4 py-1 text-xl text-cream">{t("theAnswer")}</span>}
              </span>
              {res && who.length > 0 && <span className="text-2xl">{who.join(tr("listSeparator"))}</span>}
            </li>
          );
        })}
      </ul>

      {game.phase === "answer_open" ? (
        <div className="flex flex-col gap-2">
          <span className="text-2xl font-bold" data-testid="knowme-picked-count">
            {t("pickedCount", { count: fmt(game.picked.length), total: fmt(game.players.length) })}
          </span>
          <ul className="flex flex-wrap gap-3">
            {game.players.map((id) => {
              const done = game.picked.includes(id);
              return (
                <li key={id} className={`flex items-center gap-2 rounded-full ink-border px-4 py-2 text-xl font-bold ${done ? "bg-sunflower" : "bg-paper"}`}>
                  {nameOf(id)}
                  {done && <span className="rounded-full bg-ink px-2 text-sm text-cream">{t("picked")}</span>}
                  <ConnBadge status={tracker.statuses[id] ?? "offline"} />
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        res && (
          <div className="flex items-end gap-4" data-testid="knowme-reveal">
            <Kassa mood={res.correct.length > 0 ? "laughing" : "shocked"} size={110} />
            <SpeechBubble className="text-3xl">
              <span data-testid="kassa-line">{line}</span>
              {res.hotPoints > 0 && <span className="ms-3 rounded-full bg-chair px-3 font-bold text-ink">{t("hotPoints", { points: fmt(res.hotPoints), name: hotName })}</span>}
            </SpeechBubble>
          </div>
        )
      )}

      {game.phase === "reveal" && (
        <div className="mt-auto flex justify-end">
          <Button tone="sunflower" size="xl" onClick={() => onCommand("advance")} disabled={busy} data-testid="host-advance">
            {last ? t("results") : t("next")}
          </Button>
        </div>
      )}
    </div>
  );
}
