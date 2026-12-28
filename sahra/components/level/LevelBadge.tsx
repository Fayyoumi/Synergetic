"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber } from "@/lib/i18n/digits";
import { levelFor } from "@/lib/game/levels";

/** A round level badge: the level number inside a progress ring (sunflower on ink). */
export function LevelBadge({ xp, size = 56, className }: { xp: number; size?: number; className?: string }) {
  const t = useTranslations("levels");
  const locale = useLocale();
  const info = levelFor(xp);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${className ?? ""}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={t("badgeLabel", { level: formatNumber(info.level, locale), rank: t(`ranks.${info.rank}`) })}
      data-testid="level-badge"
      data-level={info.level}
    >
      <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true" className="absolute inset-0 -rotate-90">
        <circle cx="28" cy="28" r={r + 3} fill="#2B1B17" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="#6B5147" strokeWidth="5" />
        {info.progress > 0 && <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="#FFC93C"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${c * info.progress} ${c}`}
        />}
      </svg>
      <span className="display-text relative text-cream" style={{ fontSize: size * 0.4 }} aria-hidden="true">
        {formatNumber(info.level, locale)}
      </span>
    </span>
  );
}

/** Level name + XP bar ("Level 3 · Regular", "120 / 200 XP to level 4"). */
export function XpBar({ xp, tone = "light" }: { xp: number; tone?: "light" | "dark" }) {
  const t = useTranslations("levels");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const info = levelFor(xp);
  const max = info.levelSize === 0;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="display-text text-xl">{t("levelRank", { level: fmt(info.level), rank: t(`ranks.${info.rank}`) })}</span>
        <span className={`text-xs font-semibold ${tone === "dark" ? "text-cream" : "text-muted"}`}>
          {max ? t("maxLevel") : t("toNext", { xp: fmt(info.toNext), next: fmt(info.level + 1) })}
        </span>
      </div>
      <div
        className={`h-4 overflow-hidden rounded-full border-2 ${tone === "dark" ? "border-cream bg-ink" : "border-ink bg-cream"}`}
        role="progressbar"
        aria-label={t("progressLabel")}
        aria-valuemin={0}
        aria-valuemax={max ? 1 : info.levelSize}
        aria-valuenow={max ? 1 : info.intoLevel}
      >
        <div className="h-full rounded-full bg-sunflower transition-[width] duration-700" style={{ width: `${Math.round(info.progress * 100)}%` }} />
      </div>
    </div>
  );
}
