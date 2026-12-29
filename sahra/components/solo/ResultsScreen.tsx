"use client";

import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Button, ButtonLink } from "@/components/ui";
import { ShareButton } from "@/components/share/ShareButton";
import { formatNumber } from "@/lib/i18n/digits";
import { Kassa } from "@/components/Kassa";
import { SpeechBubble } from "@/components/ui";
import { useKassa } from "@/lib/kassa/useKassa";
import type { SummaryView } from "@/lib/solo/api";
import { Confetti } from "@/components/fx/Confetti";
import { CountUp } from "@/components/fx/CountUp";
import { LevelBadge, XpBar } from "@/components/level/LevelBadge";
import { levelsGained } from "@/lib/game/levels";
import { useProfile } from "@/lib/profile/client";
import { Link } from "@/i18n/navigation";
import { TierBadge } from "@/components/leagues/TierBadge";
import { useLeague } from "@/lib/leagues/client";

/** End of a solo game: score, correct count, best streak, XP, badges, play again / share. */
export function ResultsScreen({
  summary,
  mode,
  total,
  onAgain,
}: {
  summary: SummaryView;
  mode: "classic" | "daily" | "sudden";
  total: number | null;
  onAgain: (() => void) | null;
}) {
  const t = useTranslations("results");
  const tb = useTranslations("badges");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const tp = useTranslations("play");
  const ts = useTranslations("share");
  const say = useKassa();
  const tl = useTranslations("levels");
  const tlg = useTranslations("leagues");
  const { league } = useLeague();
  // The profile is read after the game is saved, so its XP already includes this round.
  const profile = useProfile();
  const xpAfter = profile?.ok ? profile.profile.totalXp : null;
  const levelUp = xpAfter !== null && levelsGained(xpAfter - summary.xp, xpAfter) > 0;
  const kassaLine = summary.badges.includes("perfect_round")
    ? say("perfect_round", "family", summary.points)
    : say(summary.correct > 0 ? "final_winner" : "timeout", "family", summary.points);
  const gameName = tp(`games.${mode === "classic" ? "trivia" : mode}.name`);
  const lines = [
    total !== null && mode !== "sudden"
      ? t("correctOf", { correct: fmt(summary.correct), total: fmt(total) })
      : t("correctOpen", { correct: fmt(summary.correct) }),
    `${t("bestStreak")}: ${fmt(summary.bestStreak)}`,
  ];

  return (
    <div className="flex flex-1 flex-col gap-4" data-testid="results">
      {(summary.correct > 0 || levelUp) && <Confetti key={levelUp ? "up" : "done"} count={levelUp ? 60 : 36} />}
      <section className="anim-pop flex flex-col items-center gap-1 rounded-[26px] chunky-card bg-tomato px-4 py-6 text-cream">
        <span className="font-bold">{t("yourScore")}</span>
        <CountUp value={summary.points} className="display-text text-7xl" testId="final-score" />
        <span>
          {total !== null && mode !== "sudden"
            ? t("correctOf", { correct: fmt(summary.correct), total: fmt(total) })
            : t("correctOpen", { correct: fmt(summary.correct) })}
        </span>
      </section>

      <dl className="grid grid-cols-3 gap-3">
        {[
          [t("correct"), fmt(summary.correct)],
          [t("bestStreak"), fmt(summary.bestStreak)],
          [t("xp"), t("xpValue", { xp: fmt(summary.xp) })],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse items-center gap-1 rounded-[18px] ink-border bg-paper py-4">
            <dt className="text-sm">{label}</dt>
            <dd className="display-text text-3xl">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex items-center gap-3 rounded-[22px] ink-border bg-paper p-4" data-testid="level-progress" aria-live="polite">
        <LevelBadge xp={xpAfter ?? 0} size={60} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {levelUp ? (
            <p className="anim-pop display-text text-2xl text-tomato" data-testid="level-up">
              {tl("levelUp")}
            </p>
          ) : (
            <p className="text-sm font-bold text-chair">{tl("xpGained", { xp: fmt(summary.xp) })}</p>
          )}
          <XpBar xp={xpAfter ?? 0} />
        </div>
      </section>

      <Link href="/leagues" className="flex min-h-14 items-center gap-3 rounded-[18px] ink-border bg-paper px-4 font-bold chunky" data-testid="results-league">
        <TierBadge tier={league?.access === "ok" ? league.tier : null} size={30} />
        <span className="flex-1">{tlg("resultsLink")}</span>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="flip-rtl" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>

      {summary.badges.length > 0 && (
        <section aria-labelledby="badges-title" className="flex flex-col gap-2">
          <h2 id="badges-title" className="font-bold">
            {t("badgesTitle")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {summary.badges.map((b) => (
              <li key={b}>
                <Chip tone="sunflower">{tb(b)}</Chip>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex items-end gap-3">
        <Kassa mood={summary.correct > 0 ? "laughing" : "sad"} size={80} className="shrink-0" animated />
        <SpeechBubble className="flex-1">
          <span data-testid="kassa-line">{kassaLine}</span>
        </SpeechBubble>
      </div>

      {summary.dayStreak > 0 && <p className="font-semibold">{t("dayStreak", { days: fmt(summary.dayStreak) })}</p>}
      {(summary.freezesUsed ?? 0) > 0 && (
        <p className="anim-pop self-start rounded-full ink-border bg-chair px-4 py-1 font-bold text-ink" data-testid="freeze-used">
          {t("freezeUsed", { count: summary.freezesUsed!, countText: fmt(summary.freezesUsed!) })}
        </p>
      )}
      {mode === "daily" && <p className="rounded-[16px] ink-border bg-paper px-4 py-3">{t("dailyDone")}</p>}

      <div className="mt-auto grid grid-cols-2 gap-3">
        {onAgain ? (
          <Button tone="ink" size="lg" onClick={onAgain} data-testid="play-again">
            <span className="text-sunflower">{t("again")}</span>
          </Button>
        ) : (
          <ButtonLink href="/play/solo" tone="ink" size="lg">
            <span className="text-sunflower">{t("backToGames")}</span>
          </ButtonLink>
        )}
        <ShareButton
          what="solo_result"
          card={{
            kind: "result",
            heading: gameName,
            label: ts("resultLabel"),
            value: fmt(summary.points),
            lines,
            badges: summary.badges.map((b) => tb(b)),
            kassa: summary.correct > 0 ? "laughing" : "sad",
          }}
        />
      </div>
    </div>
  );
}
