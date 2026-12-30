"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ButtonLink } from "@/components/ui";
import type { TriviaStats } from "@/lib/game/triviaStats";
import { formatNumber } from "@/lib/i18n/digits";
import { ensureGuestSession } from "@/lib/supabase/session";

type CategoryKey = "geo" | "sport" | "food" | "hist" | "sci" | "tv" | "lang" | "flags" | "logos" | "music" | "riddles" | "maps";

/** Profile: my trivia stats. The section keeps its size while loading ("…" values). */
export function TriviaStatsCard() {
  const t = useTranslations("stats");
  const tc = useTranslations("categories");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [stats, setStats] = useState<TriviaStats | null>(null);

  useEffect(() => {
    let alive = true;
    void ensureGuestSession()
      .then(() => fetch("/api/me/stats", { cache: "no-store" }))
      .then((r) => r.json())
      .then((r) => alive && r.ok && setStats(r.stats))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const cat = (c: string) => tc(c as CategoryKey);
  const tiles: [string, string, string][] = [
    ["answered", t("answered"), stats ? fmt(stats.answered) : "…"],
    ["rate", t("rate"), stats ? (stats.rate === null ? "–" : t("percent", { n: fmt(stats.rate) })) : "…"],
    ["speed", t("speed"), stats ? (stats.avgTimeLeft === null ? "–" : t("seconds", { n: fmt(stats.avgTimeLeft) })) : "…"],
  ];
  return (
    <section aria-labelledby="stats-h" className="flex flex-col gap-3" data-testid="trivia-stats" aria-busy={!stats}>
      <h2 id="stats-h" className="display-text text-2xl">
        {t("title")}
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {tiles.map(([id, label, value]) => (
          <div key={id} className="flex flex-col gap-1 rounded-[16px] ink-border bg-paper p-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="display-text text-2xl" data-testid={`stats-${id}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {stats && stats.answered === 0 && (
        <div className="flex flex-col items-start gap-2" data-testid="stats-empty">
          <p className="text-muted">{t("empty")}</p>
          <ButtonLink href="/play/trivia" tone="sunflower" size="md">
            {t("play")}
          </ButtonLink>
        </div>
      )}
      {stats && (stats.strongest || stats.weakest) && (
        <div className="flex flex-col gap-2">
          {stats.strongest && (
            <p className="rounded-[16px] ink-border bg-chair p-3 font-bold" data-testid="stats-strongest">
              {t("strongest", { category: cat(stats.strongest) })}
            </p>
          )}
          {stats.weakest && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] ink-border bg-cream p-3" data-testid="stats-weakest">
              <p className="font-bold">{t("weakest", { category: cat(stats.weakest) })}</p>
              <ButtonLink href={`/play/trivia?cat=${stats.weakest}`} tone="sunflower" size="md" data-testid="stats-practice">
                {t("practice")}
              </ButtonLink>
            </div>
          )}
        </div>
      )}
      {stats && stats.categories.length > 0 && (
        <ul className="flex flex-col gap-2" data-testid="stats-categories">
          {stats.categories.map((c) => (
            <li key={c.category} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm font-bold">
                <span>{cat(c.category)}</span>
                <span className="flex shrink-0 gap-3">
                  <bdi>{t("catCount", { correct: fmt(c.correct), answered: fmt(c.answered) })}</bdi>
                  <bdi className="min-w-10 text-end">{t("percent", { n: fmt(c.rate) })}</bdi>
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full ink-border bg-paper" aria-hidden="true">
                <div className="h-full bg-sunflower" style={{ width: `${c.rate}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
