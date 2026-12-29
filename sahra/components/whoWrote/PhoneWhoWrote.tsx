"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { Button } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import type { Seat } from "@/lib/rooms/api";
import type { GameErrorCode, SecretView, WhoWrotePublicView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";

type Props = {
  game: WhoWrotePublicView;
  mySeatId: string;
  seats: Seat[];
  secret: SecretView | null;
  offset: number;
  onWrite: (stage: number, text: string) => Promise<{ ok: boolean; error?: GameErrorCode }>;
  onGuess: (stage: number, target: string) => Promise<boolean>;
  onVeto: (stage: number) => Promise<boolean>;
  onTimeUp: () => void;
};

const MAX = 80;

/** Phone for "Who wrote it?": answer in secret, then guess who wrote each card (or keep / skip your own). */
export function PhoneWhoWrote({ game, mySeatId, seats, secret, offset, onWrite, onGuess, onVeto, onTimeUp }: Props) {
  const t = useTranslations("whoWrote");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "?";
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<{ stage: number; text: string } | null>(null);
  const [guessed, setGuessed] = useState<{ stage: number; target: string } | null>(null);
  const [vetoed, setVetoed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = game.phase === "write_open" || game.phase === "guess_open";
  const seconds = useQuestionCountdown(game.startedAt, offset, open, () => setTimeout(onTimeUp, 300 + Math.random() * 1200), game.phase === "guess_open" ? game.guessSeconds : game.writeSeconds);

  const mine = secret?.kind === "who_wrote_mine" && secret.stage === game.stage ? secret : null;
  const res = game.phase === "reveal" ? game.result : null;
  const isMine = res ? res.author === mySeatId || (!!mine?.mine && !!res.vetoed) : !!mine?.mine;
  const myText = sent?.stage === game.stage ? sent.text : (mine?.text ?? null);
  const myGuess = guessed?.stage === game.stage ? guessed.target : (mine?.guess ?? null);
  const wrote = myText !== null || game.written.includes(mySeatId);
  const done = myGuess !== null || game.done.includes(mySeatId);
  const inGame = game.players.includes(mySeatId);

  if (game.phase === "final" && game.final) {
    const me = game.final.standings.find((s) => s.seatId === mySeatId);
    return (
      <div className="flex flex-col gap-4" data-testid="phone-who-wrote" data-phase="final">
        {me?.rank === 1 && <Confetti />}
        <div className="flex items-end gap-3">
          <Kassa mood="laughing" size={100} />
          <h2 className="display-text text-3xl">{t("finalTitle")}</h2>
        </div>
        {me && (
          <p className="display-text text-4xl" data-testid="who-wrote-my-points">
            {t("yourPoints", { points: fmt(me.points) })}
          </p>
        )}
        {game.final.pokerFace && (
          <p className="font-bold">{t("pokerFace", { name: nameOf(game.final.pokerFace.seatId), count: game.final.pokerFace.fooled, countText: fmt(game.final.pokerFace.fooled) })}</p>
        )}
      </div>
    );
  }

  const header = (
    <div className="flex items-center justify-between gap-2">
      <Chip>{game.phase === "write_open" ? t("roundOf", { n: fmt(game.set + 1), total: fmt(game.sets) }) : t("cardOf", { n: fmt(game.card + 1), total: fmt(game.cards) })}</Chip>
      {open && (
        <Chip tone="sunflower" size="lg">
          {t("seconds", { s: fmt(seconds) })}
        </Chip>
      )}
    </div>
  );

  if (!inGame || !game.prompt) {
    return (
      <div className="flex flex-col gap-4" data-testid="phone-who-wrote" data-phase={game.phase}>
        {header}
        <p className="rounded-[18px] ink-border bg-paper p-4 text-lg">{t("waitNext")}</p>
      </div>
    );
  }

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    const r = await onWrite(game.stage, text);
    setBusy(false);
    if (r.ok || r.error === "already_written") {
      setSent({ stage: game.stage, text });
      setDraft("");
    } else setError(t(`errors.${r.error === "too_long" || r.error === "flagged" ? r.error : "generic"}`));
  };
  const guess = async (target: string) => {
    if (busy || done) return;
    setBusy(true);
    const ok = await onGuess(game.stage, target);
    setBusy(false);
    if (ok) setGuessed({ stage: game.stage, target });
  };
  const veto = async () => {
    if (busy) return;
    setBusy(true);
    if (await onVeto(game.stage)) setVetoed(game.stage);
    setBusy(false);
  };

  const myResultGuess = res?.guesses[mySeatId] ?? null;

  return (
    <div className="flex flex-col gap-4" data-testid="phone-who-wrote" data-phase={game.phase} data-mine={isMine ? "true" : undefined}>
      {header}
      <p className="display-text text-2xl leading-snug" data-testid="who-wrote-prompt">
        {game.prompt}
      </p>

      {game.phase === "write_open" &&
        (wrote ? (
          <div className="flex flex-col gap-2 rounded-[18px] ink-border bg-paper p-4" data-testid="who-wrote-written">
            <p className="text-lg font-bold">{t("lockedWrite")}</p>
            {myText && <p dir="auto">{t("yourAnswer", { text: myText })}</p>}
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <p className="font-bold">{t("writeAsk")}</p>
            <p className="text-sm text-muted">{t("writeHint")}</p>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">{t("writeLabel")}</span>
              <textarea
                value={draft}
                maxLength={MAX}
                rows={2}
                onChange={(e) => setDraft(e.target.value)}
                dir="auto"
                className="min-h-14 rounded-[16px] ink-border bg-cream px-4 py-3 text-xl"
                data-testid="who-wrote-input"
              />
            </label>
            {error && (
              <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold" data-testid="who-wrote-error">
                {error}
              </p>
            )}
            <Button tone="sunflower" size="lg" block type="submit" disabled={busy || !draft.trim()} data-testid="who-wrote-send">
              {t("send")}
            </Button>
          </form>
        ))}

      {(game.phase === "guess_open" || res) && game.answer && (
        <blockquote className="rounded-[20px] ink-border-thick bg-cream p-4 text-xl font-bold" dir="auto" data-testid="who-wrote-card">
          {game.answer}
        </blockquote>
      )}

      {game.phase === "guess_open" &&
        (isMine ? (
          <div className="flex flex-col gap-3 rounded-[20px] ink-border bg-sunflower p-4" data-testid="who-wrote-mine">
            <p className="display-text text-2xl">{t("mineTitle")}</p>
            <p>{t("mineHint")}</p>
            {done ? (
              <p className="font-bold" data-testid="who-wrote-kept">
                {t("kept")}
              </p>
            ) : (
              <Button tone="paper" size="lg" block onClick={() => void guess(mySeatId)} disabled={busy} data-testid="who-wrote-keep">
                {t("keep")}
              </Button>
            )}
            <Button tone="tomato" size="lg" block onClick={() => void veto()} disabled={busy || vetoed === game.stage} data-testid="who-wrote-veto">
              {t("veto")}
            </Button>
          </div>
        ) : (
          <>
            <p className="font-bold">{done ? t("lockedGuess") : t("guessAsk")}</p>
            <ul className="grid grid-cols-2 gap-3" aria-label={t("guessAsk")}>
              {game.players
                .filter((p) => p !== mySeatId)
                .map((p) => {
                  const chosen = myGuess === p;
                  return (
                    <li key={p}>
                      <button
                        type="button"
                        disabled={done || busy}
                        aria-pressed={chosen}
                        onClick={() => void guess(p)}
                        className={`chunky min-h-14 w-full rounded-[18px] px-3 text-lg font-bold text-ink disabled:cursor-default ${chosen ? "ink-border-thick bg-sunflower" : "ink-border bg-cream"}`}
                        data-testid={`who-wrote-guess-${nameOf(p)}`}
                      >
                        {nameOf(p)}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </>
        ))}

      {res && (
        <div className="anim-pop flex flex-col gap-2" data-testid="who-wrote-result" role="status">
          {res.vetoed === "before" ? (
            <p className="font-bold">{t("skippedBefore")}</p>
          ) : isMine ? (
            <>
              <p className="display-text text-2xl" data-testid="who-wrote-fooled">
                {res.fooled > 0 ? t("youFooled", { count: res.fooled, countText: fmt(res.fooled) }) : t("nobodyFooled")}
              </p>
              {!res.vetoed && (
                <Button tone="paper" size="lg" block onClick={() => void veto()} disabled={busy} data-testid="who-wrote-hide">
                  {t("vetoAfter")}
                </Button>
              )}
              {res.vetoed === "after" && <p>{t("hiddenAfter")}</p>}
            </>
          ) : myResultGuess === null ? (
            <p className="font-bold">{t("noGuess")}</p>
          ) : res.correct.includes(mySeatId) ? (
            <p className="display-text self-start rounded-[16px] ink-border bg-chair px-4 py-1 text-2xl text-ink" data-testid="who-wrote-right">
              <Confetti />
              {t("correct")}
            </p>
          ) : (
            <p className="display-text text-2xl" data-testid="who-wrote-wrong">
              {t("wrong")}
            </p>
          )}
          {res.author && res.author !== mySeatId && <p className="font-bold">{t("by", { name: nameOf(res.author) })}</p>}
          {res.vetoed !== "before" && (
            <p className="font-bold">
              {t("roundPoints", { points: fmt(res.points[mySeatId] ?? 0) })} · {t("yourPoints", { points: fmt(game.scores[mySeatId] ?? 0) })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
