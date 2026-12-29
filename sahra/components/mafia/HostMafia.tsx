"use client";

import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { ConnBadge } from "@/components/room/Presence";
import { Button, SpeechBubble } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import type { PresenceTracker } from "@/lib/realtime/presence";
import type { Seat } from "@/lib/rooms/api";
import type { MafiaPublicView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { playSound } from "@/lib/sound";
import { MafiaOutcome, PhaseChip, RolesInGame } from "./MafiaParts";

type Props = {
  game: MafiaPublicView;
  seats: Seat[];
  tracker: PresenceTracker;
  offset: number;
  busy: boolean;
  onCommand: (action: "advance" | "lobby") => void;
  onTimeUp: () => void;
  onEnd: () => void;
};

/** TV narrator screen for Mafia. It shows only what the whole table may know: never a role before the end. */
export function HostMafia({
  game,
  seats,
  tracker,
  offset,
  busy,
  onCommand,
  onTimeUp,
  onEnd,
}: Props) {
  const t = useTranslations("mafia");
  const th = useTranslations("host");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "?";
  const active = game.phase === "night" || game.phase === "day";
  const seconds = useQuestionCountdown(
    game.startedAt,
    offset,
    active,
    onTimeUp,
    game.phase === "day" ? game.daySeconds : game.nightSeconds,
  );
  useEffect(() => {
    if (active && seconds > 0 && seconds <= 5) playSound("tick");
  }, [seconds, active]);
  const outcomeKey =
    game.phase === "morning" ||
    game.phase === "verdict" ||
    game.phase === "final"
      ? `${game.phase}:${game.round}`
      : null;
  useEffect(() => {
    if (outcomeKey) playSound("reveal");
  }, [outcomeKey]);

  const dark = game.phase === "roles" || game.phase === "night";
  const living = game.players.filter((p) => game.alive[p]);
  const line =
    game.phase === "roles"
      ? t("host.rolesLine")
      : game.phase === "night"
        ? t("host.nightLine")
        : game.phase === "day"
          ? t("host.dayLine")
          : null;

  const roster = (
    <ul className="grid grid-cols-4 gap-3" data-testid="mafia-roster">
      {game.players.map((id) => {
        const out = !game.alive[id];
        const done =
          game.phase === "roles"
            ? game.ready.includes(id)
            : game.acted.includes(id);
        const role = game.final?.players.find((p) => p.seatId === id)?.role;
        return (
          <li
            key={id}
            className={`flex items-center justify-between gap-2 rounded-[18px] border-2 px-4 py-3 text-2xl ${
              out
                ? "border-current opacity-60 line-through"
                : dark
                  ? "border-cream bg-cream/10"
                  : "border-ink bg-paper text-ink"
            }`}
            data-testid={`mafia-seat-${nameOf(id)}`}
            data-out={out ? "true" : undefined}
          >
            <span className="min-w-0 font-bold">
              <span
                dir="auto"
                className="inline-block max-w-full truncate align-bottom"
              >
                {nameOf(id)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {role && (
                <span className="text-lg no-underline">
                  {t(`roles.${role}.name`)}
                </span>
              )}
              {out ? (
                <span className="rounded-full bg-tomato px-2 text-lg text-cream no-underline">
                  {t("host.outBadge")}
                </span>
              ) : (
                (game.phase === "roles" || active) &&
                done && (
                  <span className="rounded-full bg-chair px-2 text-lg font-bold text-ink">
                    {t("host.done")}
                  </span>
                )
              )}
              <ConnBadge status={tracker.statuses[id] ?? "offline"} large />
            </span>
          </li>
        );
      })}
    </ul>
  );

  if (game.phase === "final" && game.final) {
    const sorted = [...game.final.players].sort((a, b) => b.points - a.points);
    return (
      <div
        className="flex flex-1 flex-col gap-6 px-10 pb-8"
        data-testid="host-mafia"
        data-phase="final"
      >
        <Confetti />
        <div className="flex items-center gap-6">
          <Kassa
            mood={game.final.winner === "village" ? "laughing" : "shocked"}
            size={140}
          />
          <div className="flex-1">
            <MafiaOutcome game={game} nameOf={nameOf} large />
          </div>
        </div>
        <h3 className="display-text text-4xl">{t("final.whoWasWho")}</h3>
        <ul className="grid grid-cols-3 gap-3" data-testid="mafia-final-roles">
          {sorted.map((p) => (
            <li
              key={p.seatId}
              className={`flex items-center justify-between gap-3 rounded-[18px] ink-border px-4 py-3 text-2xl ${p.role === "mafia" ? "bg-tomato text-cream" : "bg-paper text-ink"}`}
            >
              <span className="min-w-0">
                <span className="block font-bold">{nameOf(p.seatId)}</span>
                <span className="block text-lg">
                  {t(`roles.${p.role}.name`)}
                  {!p.alive && ` · ${t("final.out")}`}
                </span>
              </span>
              <span className="display-text text-3xl">{fmt(p.points)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex gap-4">
          <Button
            tone="tomato"
            size="xl"
            onClick={() => onCommand("lobby")}
            disabled={busy}
            data-testid="host-again"
          >
            {t("host.newRound")}
          </Button>
          <Button tone="paper" size="xl" onClick={onEnd}>
            {th("end")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-1 flex-col gap-6 px-10 pb-8 pt-4 ${dark ? "bg-ink text-cream" : "text-ink"}`}
      data-testid="host-mafia"
      data-phase={game.phase}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h2 className="display-text text-5xl">{t("title")}</h2>
          <PhaseChip phase={game.phase} round={game.round} large />
        </div>
        {active && (
          <Chip tone="sunflower" size="lg" data-testid="mafia-host-seconds">
            {t("host.seconds", { s: fmt(seconds) })}
          </Chip>
        )}
      </div>

      {line ? (
        <div className="flex items-end gap-5">
          <Kassa
            mood={game.phase === "night" ? "cheeky" : "neutral"}
            size={140}
          />
          <SpeechBubble className="flex-1 text-3xl text-ink">
            <span data-testid="kassa-line">{line}</span>
          </SpeechBubble>
        </div>
      ) : (
        <div className="flex items-center gap-6">
          <Kassa
            mood={
              game.lastNight?.killed && game.phase === "morning"
                ? "sad"
                : game.lastDay?.exiledWasMafia
                  ? "laughing"
                  : "shocked"
            }
            size={140}
          />
          <div className="flex-1">
            <MafiaOutcome game={game} nameOf={nameOf} large />
          </div>
        </div>
      )}

      {game.phase === "day" && <p className="text-2xl">{t("dayBody")}</p>}
      {(game.phase === "roles" || game.phase === "night") && (
        <RolesInGame counts={game.roleCounts} large />
      )}

      {active && (
        <p className="display-text text-3xl" data-testid="mafia-acted">
          {t(game.phase === "day" ? "host.votedCount" : "host.acted", {
            done: fmt(game.acted.filter((a) => game.alive[a]).length),
            total: fmt(living.length),
          })}
        </p>
      )}
      {game.phase === "roles" && (
        <p className="display-text text-3xl">
          {t("waitingReady", {
            done: fmt(game.ready.length),
            total: fmt(game.players.length),
          })}
        </p>
      )}

      {roster}

      <div className="mt-auto flex justify-end gap-4">
        {game.phase === "morning" && (
          <Button
            tone="sunflower"
            size="xl"
            onClick={() => onCommand("advance")}
            disabled={busy}
            data-testid="host-to-day"
          >
            {t("host.toDay")}
          </Button>
        )}
        {game.phase === "verdict" && (
          <Button
            tone="sunflower"
            size="xl"
            onClick={() => onCommand("advance")}
            disabled={busy}
            data-testid="host-next-night"
          >
            {t("host.nextNight")}
          </Button>
        )}
        {game.phase === "roles" && (
          <Button
            tone="sunflower"
            size="xl"
            onClick={() => onCommand("advance")}
            disabled={busy}
            data-testid="host-start-night"
          >
            {t("host.startNight")}
          </Button>
        )}
      </div>
    </div>
  );
}
