"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useProfile } from "@/lib/profile/client";
import { LevelBadge, XpBar } from "./LevelBadge";

/**
 * Home-screen player card: avatar, name, level ring and XP bar, plus a nudge for guests
 * to make an account. Same size while loading, so nothing shifts.
 */
export function PlayerCard() {
  const t = useTranslations("levels");
  const tp = useTranslations("profile");
  const result = useProfile();
  const profile = result?.ok ? result.profile : null;
  const xp = profile?.totalXp ?? 0;
  const name = profile?.displayName || tp("guest");
  return (
    <section className="flex flex-col gap-3 rounded-[22px] chunky-card bg-ink p-4 text-cream" data-testid="player-card" aria-busy={!result}>
      <div className="flex items-center gap-3">
        <Link href="/profile" className="relative shrink-0" aria-label={tp("title")}>
          <span
            aria-hidden="true"
            className="display-text flex h-14 w-14 items-center justify-center rounded-full border-[3px] border-cream text-2xl text-ink"
            style={{ background: profile?.avatarColor ?? "#FFC93C" }}
          >
            <span className={profile?.avatarColor === "#2B1B17" ? "text-cream" : ""}>{profile ? name.trim().charAt(0) : ""}</span>
          </span>
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-lg font-bold">{result ? name : "…"}</span>
          <span className="text-xs text-sunflower">{profile?.isGuest === false ? t("accountSaved") : t("guestPlaying")}</span>
        </div>
        <LevelBadge xp={xp} size={52} />
      </div>
      <XpBar xp={xp} tone="dark" />
      {profile?.isGuest !== false && (
        <Link href="/login" className="inline-flex min-h-11 items-center justify-between gap-2 rounded-[14px] bg-sunflower px-4 font-bold text-ink chunky" data-testid="save-progress">
          <span>{t("saveProgress")}</span>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="flip-rtl" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
      )}
    </section>
  );
}
