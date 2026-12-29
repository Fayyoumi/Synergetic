"use client";

import { useLocale, useTranslations } from "next-intl";
import { Fragment } from "react";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { FramedAvatar } from "@/components/shop/FramedAvatar";
import { ButtonLink, SpeechBubble } from "@/components/ui";
import { TIERS, tierName, timeLeft } from "@/lib/game/leagues";
import { formatNumber } from "@/lib/i18n/digits";
import { useLeague } from "@/lib/leagues/client";
import type { LeagueView } from "@/lib/leagues/api";
import { TierBadge } from "./TierBadge";

function Header({ league }: { league: LeagueView | null }) {
  const t = useTranslations("leagues");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const tier = league ? tierName(league.tier) : null;
  const left = league ? timeLeft(new Date(league.endsAt), new Date()) : null;
  return (
    <section
      className="flex items-center gap-4 rounded-[22px] chunky-card bg-ink p-4 text-cream"
      data-testid="league-header"
      aria-busy={!league}
    >
      <TierBadge tier={league?.tier ?? null} size={68} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="display-text text-3xl" data-testid="league-tier">
          {tier ? t("tierLeague", { tier: t(`tiers.${tier}`) }) : "…"}
        </h2>
        <p className="text-sm text-sunflower">
          {left
            ? left.days > 0
              ? t("endsIn", { days: fmt(left.days), hours: fmt(left.hours) })
              : t("endsInHours", { hours: fmt(left.hours) })
            : "…"}
        </p>
        <p className="text-sm font-bold" data-testid="league-my-rank">
          {league?.joined && league.myRank
            ? t("myRank", {
                rank: fmt(league.myRank),
                total: fmt(league.standings.length),
              })
            : " "}
        </p>
      </div>
    </section>
  );
}

function LastWeek({ last }: { last: NonNullable<LeagueView["lastWeek"]> }) {
  const t = useTranslations("leagues");
  const locale = useLocale();
  const now =
    last.result === "up"
      ? last.tier + 1
      : last.result === "down"
        ? last.tier - 1
        : last.tier;
  const tone =
    last.result === "up"
      ? "bg-chair text-ink"
      : last.result === "down"
        ? "bg-tomato text-cream"
        : "bg-paper text-ink";
  return (
    <section
      className={`anim-pop flex items-center gap-3 rounded-[20px] ink-border p-4 ${tone}`}
      data-testid="league-last"
      data-result={last.result}
      role="status"
    >
      {last.result === "up" && <Confetti />}
      <Kassa
        mood={
          last.result === "up"
            ? "laughing"
            : last.result === "down"
              ? "sad"
              : "neutral"
        }
        size={64}
        className="shrink-0"
      />
      <div className="flex flex-col gap-0.5">
        <p className="display-text text-2xl">
          {t(`last.${last.result}`, { tier: t(`tiers.${tierName(now)}`) })}
        </p>
        <p className="text-sm">
          {t("last.rank", { rank: formatNumber(last.rank, locale) })}
        </p>
      </div>
    </section>
  );
}

function Ladder({ tier }: { tier: number }) {
  const t = useTranslations("leagues");
  return (
    <section aria-labelledby="ladder-title" className="flex flex-col gap-2">
      <h3 id="ladder-title" className="font-bold">
        {t("ladder")}
      </h3>
      <ol className="grid grid-cols-5 gap-2">
        {TIERS.map((name, i) => {
          const on = i + 1 === tier;
          return (
            <li
              key={name}
              className={`flex flex-col items-center gap-1 rounded-[16px] px-1 py-2 text-center text-xs font-bold ${on ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
              aria-current={on ? "true" : undefined}
            >
              <TierBadge tier={i + 1} size={30} />
              <span>{t(`tiers.${name}`)}</span>
              {on && <span className="sr-only">{t("current")}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Standings({ league }: { league: LeagueView }) {
  const t = useTranslations("leagues");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const firstDown =
    league.standings.find((r) => r.zone === "down")?.rank ?? null;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="standings-title">
      <h3 id="standings-title" className="sr-only">
        {t("title")}
      </h3>
      <p className="text-sm text-muted">
        {league.zones.up === 0
          ? t("rulesNoUp", { down: fmt(league.zones.down) })
          : league.zones.down > 0
            ? t("rules", {
                up: fmt(league.zones.up),
                down: fmt(league.zones.down),
              })
            : t("rulesNoDown", { up: fmt(league.zones.up) })}
      </p>
      <ol className="flex flex-col gap-2" data-testid="league-standings">
        {league.standings.map((r) => (
          <Fragment key={r.rank}>
            {r.rank === 1 && r.zone === "up" && (
              <ZoneLabel tone="up">{t("upZone")}</ZoneLabel>
            )}
            {r.rank === firstDown && (
              <ZoneLabel tone="down">{t("downZone")}</ZoneLabel>
            )}
            <li
              className={`flex min-h-14 items-center gap-3 rounded-[16px] px-3 py-2 ${
                r.me
                  ? "bg-sunflower ink-border-thick"
                  : r.zone === "up"
                    ? "bg-chair/15 ink-border"
                    : r.zone === "down"
                      ? "bg-tomato/10 ink-border"
                      : "bg-paper ink-border"
              }`}
              data-testid={r.me ? "league-me" : "league-row"}
              data-zone={r.zone}
            >
              <span className="display-text w-8 text-center text-2xl">
                {fmt(r.rank)}
              </span>
              <FramedAvatar
                color={r.color}
                letter={r.name.trim().charAt(0)}
                frame={r.frame}
                size={36}
              />
              <span className="flex min-w-0 flex-1 items-center font-bold">
                <span
                  dir="auto"
                  className="inline-block max-w-full truncate align-bottom"
                >
                  {r.name}
                </span>
                {r.me && (
                  <span className="ms-2 rounded-full bg-ink px-2 py-0.5 text-xs text-sunflower">
                    {t("you")}
                  </span>
                )}
              </span>
              <span className="display-text text-xl">
                {t("xp", { xp: fmt(r.xp) })}
              </span>
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}

function ZoneLabel({
  tone,
  children,
}: {
  tone: "up" | "down";
  children: React.ReactNode;
}) {
  return (
    <li
      className={`mt-1 self-start rounded-full px-3 py-0.5 text-xs font-bold ${tone === "up" ? "bg-chair text-ink" : "bg-tomato text-cream"}`}
    >
      {children}
    </li>
  );
}

/** The weekly league page: tier, time left, last week's move, the ladder and this week's group. */
export function LeagueScreen() {
  const t = useTranslations("leagues");
  const { league, loaded } = useLeague();
  return (
    <div
      className="flex flex-col gap-4 pb-24"
      data-testid="league-screen"
      data-access={league?.access ?? (loaded ? "error" : "loading")}
    >
      <div className="flex items-end gap-3">
        <Kassa mood="cheeky" size={72} className="shrink-0" />
        <SpeechBubble className="flex-1 text-lg">{t("intro")}</SpeechBubble>
      </div>
      <Header league={league} />
      {league?.lastWeek && league.access === "ok" && (
        <LastWeek last={league.lastWeek} />
      )}
      {league && league.access !== "ok" ? (
        <section
          className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4"
          data-testid="league-locked"
        >
          <h3 className="display-text text-xl">
            {t(league.access === "minor" ? "minorTitle" : "needsYearTitle")}
          </h3>
          <p className="text-sm">
            {t(league.access === "minor" ? "minorBody" : "needsYearBody")}
          </p>
          {league.access === "needs_birth_year" && (
            <ButtonLink
              href="/profile"
              tone="sunflower"
              size="md"
              data-testid="league-add-year"
            >
              {t("addYear")}
            </ButtonLink>
          )}
        </section>
      ) : league && !league.joined ? (
        <section
          className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4"
          data-testid="league-not-joined"
        >
          <h3 className="display-text text-xl">{t("notJoinedTitle")}</h3>
          <p className="text-sm">{t("notJoinedBody")}</p>
          <ButtonLink href="/play" tone="tomato" size="md">
            {t("play")}
          </ButtonLink>
        </section>
      ) : league ? (
        <Standings league={league} />
      ) : null}
      {league?.access === "ok" && <Ladder tier={league.tier} />}
    </div>
  );
}
