"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { formatNumber } from "@/lib/i18n/digits";
import type { Seat } from "@/lib/rooms/api";
import type { KnowMePublicView, SecretView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";

type Props = {
  game: KnowMePublicView;
  mySeatId: string;
  seats: Seat[];
  secret: SecretView | null;
  offset: number;
  onPick: (index: number, choice: number) => Promise<boolean>;
  onTimeUp: () => void;
};

/** Phone controller for "Do you know me?": answer about yourself in the hot seat, or guess. */
export function PhoneKnowMe({ game, mySeatId, seats, secret, offset, onPick, onTimeUp }: Props) {
  const t = useTranslations("knowMe");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string | null) => seats.find((s) => s.id === id)?.name ?? "?";
  const [mine, setMine] = useState<{ index: number; choice: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const seconds = useQuestionCountdown(
    game.startedAt,
    offset,
    game.phase === "answer_open",
    () => setTimeout(onTimeUp, 300 + Math.random() * 1200),
    game.answerSeconds,
  );
  const inGame = game.players.includes(mySeatId);
  const hot = game.hotSeat === mySeatId;
  const synced = secret?.kind === "know_me_pick" && secret.index === game.index ? secret.choice : null;
  const myChoice = mine?.index === game.index ? mine.choice : synced;
  const done = myChoice !== null || game.picked.includes(mySeatId);

  if (game.phase === "final" && game.final) {
    const me = game.final.standings.find((s) => s.seatId === mySeatId);
    return (
      <div className="flex flex-col gap-4" data-testid="phone-knowme" data-phase="final">
        {me?.rank === 1 && <Confetti />}
        <div className="flex items-end gap-3">
          <Kassa mood="laughing" size={100} />
          <h2 className="display-text text-3xl">{t("finalTitle")}</h2>
        </div>
        {me && (
          <p className="display-text text-4xl" data-testid="knowme-my-points">
            {t("yourPoints", { points: fmt(me.points) })}
          </p>
        )}
        {game.final.bestKnown && <p className="font-bold">{t("bestKnown", { name: nameOf(game.final.bestKnown.seatId), count: game.final.bestKnown.correct, countText: fmt(game.final.bestKnown.correct) })}</p>}
      </div>
    );
  }

  const header = (
    <div className="flex items-center justify-between">
      <Chip>{t("roundOf", { n: fmt(game.index + 1), total: fmt(game.total) })}</Chip>
      {game.phase === "answer_open" && (
        <Chip tone="sunflower" size="lg">
          {t("seconds", { s: fmt(seconds) })}
        </Chip>
      )}
    </div>
  );

  if (!inGame || !game.question) {
    return (
      <div className="flex flex-col gap-4" data-testid="phone-knowme" data-phase={game.phase}>
        {header}
        <p className="rounded-[18px] ink-border bg-paper p-4 text-lg">{t("waitNext")}</p>
      </div>
    );
  }

  const res = game.phase === "reveal" ? game.result : null;
  const pick = async (choice: number) => {
    if (busy || done) return;
    setBusy(true);
    const ok = await onPick(game.index, choice);
    setBusy(false);
    if (ok) setMine({ index: game.index, choice });
  };

  return (
    <div
      className={`-mx-5 flex flex-1 flex-col gap-4 px-5 py-4 ${hot && game.phase === "answer_open" ? "bg-tomato text-cream" : ""}`}
      data-testid="phone-knowme"
      data-phase={game.phase}
      data-hot={hot ? "true" : undefined}
    >
      {header}
      <div className="flex flex-col gap-1">
        <p className="font-bold" data-testid="knowme-who">
          {hot ? t("hotSeatYou") : t("guessAsk", { name: nameOf(game.hotSeat) })}
        </p>
        <h2 className="display-text text-3xl leading-tight">{game.question.text}</h2>
        {hot && game.phase === "answer_open" && <p className="text-sm">{t("hotAsk")}</p>}
      </div>

      <ul className="flex flex-col gap-3" aria-label={game.question.text}>
        {game.question.options.map((o, i) => {
          const chosen = myChoice === i;
          const isAnswer = res?.answer === i;
          const tone = res ? (isAnswer ? "bg-chair text-ink ink-border-thick" : chosen ? "bg-paper text-ink ink-border opacity-70" : "bg-paper text-ink ink-border") : chosen ? "bg-sunflower text-ink ink-border-thick" : "bg-cream text-ink ink-border";
          return (
            <li key={i}>
              <button
                type="button"
                disabled={done || busy || !!res}
                aria-pressed={chosen}
                onClick={() => void pick(i)}
                className={`chunky flex min-h-16 w-full items-center justify-between gap-3 rounded-[20px] px-5 text-start text-xl font-bold disabled:cursor-default ${tone}`}
                data-testid={`knowme-option-${i}`}
              >
                <span>{o}</span>
                {res && isAnswer && <span className="rounded-full bg-ink px-3 py-0.5 text-sm text-cream">{t("theAnswer")}</span>}
              </button>
            </li>
          );
        })}
      </ul>

      {game.phase === "answer_open" && done && (
        <p className="rounded-[18px] border-2 border-current p-4 text-lg font-bold" data-testid="knowme-locked">
          {hot ? t("lockedHot") : t("locked")}
        </p>
      )}

      {res && (
        <div className="anim-pop flex flex-col gap-2" data-testid="knowme-result" role="status">
          {res.answer === null ? (
            <p className="text-lg font-bold">{t("noAnswer", { name: nameOf(game.hotSeat) })}</p>
          ) : hot ? (
            <p className="display-text text-2xl">{t("knewCount", { count: res.correct.length, countText: fmt(res.correct.length) })}</p>
          ) : res.correct.includes(mySeatId) ? (
            <p className="display-text self-start rounded-[16px] ink-border bg-chair px-4 py-1 text-2xl text-ink" data-testid="knowme-right">
              <Confetti />
              {t("youKnew")}
            </p>
          ) : (
            <p className="display-text text-2xl text-tomato" data-testid="knowme-wrong">
              {t("youMissed")}
            </p>
          )}
          <p className="font-bold">{t("yourPoints", { points: fmt(game.scores[mySeatId] ?? 0) })}</p>
        </div>
      )}
    </div>
  );
}
