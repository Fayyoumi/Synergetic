"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { Button } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import type { Seat } from "@/lib/rooms/api";
import type { BluffPublicView, GameErrorCode, SecretView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { BluffFact } from "./BluffFact";

type Props = {
  game: BluffPublicView;
  mySeatId: string;
  seats: Seat[];
  secret: SecretView | null;
  offset: number;
  onWrite: (index: number, text: string) => Promise<{ ok: boolean; error?: GameErrorCode }>;
  onPick: (index: number, choice: number) => Promise<boolean>;
  onTimeUp: () => void;
};

const MAX = 40;

/** Phone for "True or made up?": write a fake answer, then pick the real one. */
export function PhoneBluff({ game, mySeatId, seats, secret, offset, onWrite, onPick, onTimeUp }: Props) {
  const t = useTranslations("bluff");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "?";
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<{ index: number; text: string } | null>(null);
  const [picked, setPicked] = useState<{ index: number; choice: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = game.phase === "write_open" || game.phase === "pick_open";
  const seconds = useQuestionCountdown(game.startedAt, offset, open, () => setTimeout(onTimeUp, 300 + Math.random() * 1200), game.phase === "pick_open" ? game.pickSeconds : game.writeSeconds);

  const mine = secret?.kind === "bluff_mine" && secret.index === game.index ? secret : null;
  const myText = sent?.index === game.index ? sent.text : (mine?.text ?? null);
  const myPick = picked?.index === game.index ? picked.choice : (mine?.pick ?? null);
  const wrote = myText !== null || game.written.includes(mySeatId);
  const chose = myPick !== null || game.picked.includes(mySeatId);
  const inGame = game.players.includes(mySeatId);

  if (game.phase === "final" && game.final) {
    const me = game.final.standings.find((s) => s.seatId === mySeatId);
    return (
      <div className="flex flex-col gap-4" data-testid="phone-bluff" data-phase="final">
        {me?.rank === 1 && <Confetti />}
        <div className="flex items-end gap-3">
          <Kassa mood="laughing" size={100} />
          <h2 className="display-text text-3xl">{t("finalTitle")}</h2>
        </div>
        {me && (
          <p className="display-text text-4xl" data-testid="bluff-my-points">
            {t("yourPoints", { points: fmt(me.points) })}
          </p>
        )}
        {game.final.bestLiar && (
          <p className="font-bold">{t("bestLiar", { name: nameOf(game.final.bestLiar.seatId), count: game.final.bestLiar.fooled, countText: fmt(game.final.bestLiar.fooled) })}</p>
        )}
      </div>
    );
  }

  const header = (
    <div className="flex items-center justify-between">
      <Chip>{t("roundOf", { n: fmt(game.index + 1), total: fmt(game.total) })}</Chip>
      {open && (
        <Chip tone="sunflower" size="lg">
          {t("seconds", { s: fmt(seconds) })}
        </Chip>
      )}
    </div>
  );

  if (!inGame || !game.fact) {
    return (
      <div className="flex flex-col gap-4" data-testid="phone-bluff" data-phase={game.phase}>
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
    const r = await onWrite(game.index, text);
    setBusy(false);
    if (r.ok || r.error === "already_written") {
      setSent({ index: game.index, text });
      setDraft("");
    } else setError(t(`errors.${r.error === "too_true" || r.error === "too_long" || r.error === "flagged" ? r.error : "generic"}`));
  };
  const pick = async (choice: number) => {
    if (busy || chose) return;
    setBusy(true);
    const ok = await onPick(game.index, choice);
    setBusy(false);
    if (ok) setPicked({ index: game.index, choice });
  };

  const res = game.phase === "reveal" ? game.result : null;
  const myOptions = new Set(res ? res.options.map((o, i) => (o.authors.includes(mySeatId) ? i : -1)).filter((i) => i >= 0) : (mine?.mine ?? []));
  const fooledCount = res ? res.options.filter((o) => o.authors.includes(mySeatId)).reduce((n, o) => n + o.pickers.length, 0) : 0;
  const myResultPick = res ? res.options.findIndex((o) => o.pickers.includes(mySeatId)) : -1;

  return (
    <div className="flex flex-col gap-4" data-testid="phone-bluff" data-phase={game.phase}>
      {header}
      <p className="display-text text-2xl leading-snug" data-testid="bluff-fact">
        <BluffFact text={game.fact} answer={res ? game.options[res.truth] : null} />
      </p>

      {game.phase === "write_open" &&
        (wrote ? (
          <div className="flex flex-col gap-2 rounded-[18px] ink-border bg-paper p-4" data-testid="bluff-written">
            <p className="text-lg font-bold">{t("lockedWrite")}</p>
            {myText && <p>{t("yourFake", { text: myText })}</p>}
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
              <input
                value={draft}
                maxLength={MAX}
                onChange={(e) => setDraft(e.target.value)}
                dir="auto"
                autoComplete="off"
                className="min-h-14 rounded-[16px] ink-border bg-cream px-4 text-xl"
                data-testid="bluff-input"
              />
            </label>
            {error && (
              <p role="alert" className="rounded-[14px] ink-border bg-paper p-3 font-bold" data-testid="bluff-error">
                {error}
              </p>
            )}
            <Button tone="sunflower" size="lg" block type="submit" disabled={busy || !draft.trim()} data-testid="bluff-send">
              {t("send")}
            </Button>
          </form>
        ))}

      {(game.phase === "pick_open" || res) && (
        <>
          {game.phase === "pick_open" && <p className="font-bold">{chose ? t("lockedPick") : t("pickAsk")}</p>}
          <ul className="flex flex-col gap-3" aria-label={t("pickAsk")}>
            {game.options.map((o, i) => {
              const own = myOptions.has(i);
              const isTruth = res?.truth === i;
              const chosen = (res ? myResultPick : myPick) === i;
              const tone = res
                ? isTruth
                  ? "bg-chair ink-border-thick"
                  : chosen
                    ? "bg-paper ink-border opacity-80"
                    : "bg-paper ink-border opacity-70"
                : chosen
                  ? "bg-sunflower ink-border-thick"
                  : "bg-cream ink-border";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={own || chose || busy || !!res}
                    aria-pressed={chosen}
                    onClick={() => void pick(i)}
                    className={`chunky flex min-h-14 w-full items-center justify-between gap-3 rounded-[18px] px-4 text-start text-lg font-bold text-ink disabled:cursor-default ${tone}`}
                    data-testid={`bluff-option-${i}`}
                    data-own={own ? "true" : undefined}
                  >
                    <span dir="auto">{o}</span>
                    {own && <span className="rounded-full bg-ink px-3 py-0.5 text-sm text-cream">{t("yours")}</span>}
                    {res && isTruth && <span className="rounded-full bg-ink px-3 py-0.5 text-sm text-cream">{t("truth")}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {res && (
        <div className="anim-pop flex flex-col gap-2" data-testid="bluff-result" role="status">
          {myResultPick === res.truth ? (
            <p className="display-text self-start rounded-[16px] ink-border bg-chair px-4 py-1 text-2xl text-ink" data-testid="bluff-found">
              <Confetti />
              {t("foundTruth")}
            </p>
          ) : myResultPick >= 0 ? (
            <p className="display-text text-2xl text-tomato" data-testid="bluff-fooled">
              {t("fooledYou")}
            </p>
          ) : (
            <p className="font-bold">{t("noPick")}</p>
          )}
          {fooledCount > 0 && (
            <p className="text-lg font-bold" data-testid="bluff-you-fooled">
              {t("youFooled", { count: fooledCount, countText: fmt(fooledCount) })}
            </p>
          )}
          <p className="font-bold">
            {t("roundPoints", { points: fmt(res.points[mySeatId] ?? 0) })} · {t("yourPoints", { points: fmt(game.scores[mySeatId] ?? 0) })}
          </p>
        </div>
      )}
    </div>
  );
}
