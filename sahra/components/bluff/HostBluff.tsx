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
import type { BluffPublicView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { playSound } from "@/lib/sound";
import { BluffFact } from "./BluffFact";

type Props = {
  game: BluffPublicView;
  seats: Seat[];
  tracker: PresenceTracker;
  offset: number;
  busy: boolean;
  onCommand: (action: "advance" | "lobby") => void;
  onTimeUp: () => void;
  onEnd: () => void;
};

/** TV for "True or made up?". Nothing says which option is real, or who wrote what, until the reveal. */
export function HostBluff({ game, seats, tracker, offset, busy, onCommand, onTimeUp, onEnd }: Props) {
  const t = useTranslations("bluff");
  const th = useTranslations("host");
  const tr = useTranslations("trivia");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "?";
  const names = (ids: string[]) => ids.map(nameOf).join(tr("listSeparator"));
  const open = game.phase === "write_open" || game.phase === "pick_open";
  const total = game.phase === "pick_open" ? game.pickSeconds : game.writeSeconds;
  const seconds = useQuestionCountdown(game.startedAt, offset, open, onTimeUp, total);
  useEffect(() => {
    if (open && seconds > 0 && seconds <= 5) playSound("tick");
  }, [seconds, open]);
  const revealKey = game.phase === "reveal" ? game.index : null;
  useEffect(() => {
    if (revealKey !== null) playSound("reveal");
  }, [revealKey]);

  if (game.phase === "final" && game.final) {
    return (
      <div className="flex flex-1 flex-col gap-6 px-10 pb-8" data-testid="host-bluff" data-phase="final">
        <Confetti />
        <div className="flex items-center gap-6">
          <Kassa mood="laughing" size={140} />
          <h2 className="display-text text-6xl">{t("finalTitle")}</h2>
        </div>
        <ol className="grid grid-cols-2 gap-3" data-testid="bluff-standings">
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
        {game.final.bestLiar && (
          <p className="text-3xl font-bold" data-testid="bluff-best">
            {t("bestLiar", { name: nameOf(game.final.bestLiar.seatId), count: game.final.bestLiar.fooled, countText: fmt(game.final.bestLiar.fooled) })}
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
  const answer = res ? game.options[res.truth] : null;
  const done = game.phase === "write_open" ? game.written : game.picked;
  const line = res
    ? res.truthPickers.length === 0
      ? t("noneFound", { answer: answer ?? "" })
      : t("someFound", { names: names(res.truthPickers), answer: answer ?? "" })
    : null;
  const last = game.index >= game.total - 1;

  return (
    <div className="flex flex-1 flex-col gap-6 px-10 pb-8" data-testid="host-bluff" data-phase={game.phase}>
      <div className="flex items-center gap-5">
        {open && <Countdown seconds={seconds} total={total} size={110} />}
        <Chip size="lg">{t("roundOf", { n: fmt(game.index + 1), total: fmt(game.total) })}</Chip>
        <span className="display-text rounded-full bg-ink px-6 py-2 text-3xl text-cream">
          {game.phase === "write_open" ? t("writeAsk") : t("pickAsk")}
        </span>
      </div>

      <h2 className="display-text text-6xl leading-tight" data-testid="bluff-tv-fact">
        {game.fact && <BluffFact text={game.fact} answer={answer} />}
      </h2>

      {game.options.length > 0 && (
        <ul className="grid grid-cols-2 gap-4">
          {game.options.map((o, i) => {
            const info = res?.options[i];
            const isTruth = res?.truth === i;
            return (
              <li
                key={i}
                className={`flex flex-col gap-2 rounded-[24px] px-6 py-4 ${isTruth ? "bg-chair ink-border-thick" : "bg-paper ink-border"}`}
                data-testid={`bluff-tv-option-${i}`}
                data-truth={isTruth ? "true" : undefined}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="display-text text-4xl" dir="auto">
                    {o}
                  </span>
                  {isTruth && <span className="rounded-full bg-ink px-4 py-1 text-xl text-cream">{t("truth")}</span>}
                </span>
                {info && !isTruth && (
                  <span className="text-xl font-bold">{info.decoy ? t("kassaDecoy") : t("by", { names: names(info.authors) })}</span>
                )}
                {info && info.pickers.length > 0 && <span className="text-xl">{t("pickedBy", { names: names(info.pickers) })}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {open ? (
        <div className="flex flex-col gap-2">
          <span className="text-2xl font-bold" data-testid="bluff-count">
            {game.phase === "write_open"
              ? t("writtenCount", { count: fmt(done.length), total: fmt(game.players.length) })
              : t("pickedCount", { count: fmt(done.length), total: fmt(game.players.length) })}
          </span>
          <ul className="flex flex-wrap gap-3">
            {game.players.map((id) => {
              const did = done.includes(id);
              return (
                <li key={id} className={`flex items-center gap-2 rounded-full ink-border px-4 py-2 text-xl font-bold ${did ? "bg-sunflower" : "bg-paper"}`}>
                  {nameOf(id)}
                  {did && <span className="rounded-full bg-ink px-2 text-sm text-cream">{game.phase === "write_open" ? t("written") : t("picked")}</span>}
                  <ConnBadge status={tracker.statuses[id] ?? "offline"} />
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        res && (
          <div className="flex items-end gap-4" data-testid="bluff-reveal">
            <Kassa mood={res.truthPickers.length > 0 ? "laughing" : "shocked"} size={110} />
            <SpeechBubble className="text-3xl">
              <span data-testid="kassa-line">{line}</span>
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
