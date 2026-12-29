"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useProfile } from "@/lib/profile/client";
import { formatNumber } from "@/lib/i18n/digits";
import { useShop } from "@/lib/shop/client";
import { TokenAmount } from "@/components/shop/Coin";
import { FramedAvatar } from "@/components/shop/FramedAvatar";
import { useLocale } from "next-intl";
import { LevelBadge, XpBar } from "./LevelBadge";
import { TierBadge } from "@/components/leagues/TierBadge";
import { CupIcon } from "@/components/cup/CupIcon";
import { tierName } from "@/lib/game/leagues";
import { useLeague } from "@/lib/leagues/client";

/**
 * Home-screen player card: avatar, name, level ring and XP bar, plus a nudge for guests
 * to make an account. Same size while loading, so nothing shifts.
 */
export function PlayerCard() {
  const t = useTranslations("levels");
  const tp = useTranslations("profile");
  const ts = useTranslations("shop");
  const locale = useLocale();
  const result = useProfile();
  const shop = useShop();
  const tl = useTranslations("leagues");
  const tcup = useTranslations("cup");
  const { league } = useLeague();
  const inLeague = league?.access === "ok";
  const profile = result?.ok ? result.profile : null;
  const xp = profile?.totalXp ?? 0;
  const name = profile?.displayName || tp("guest");
  return (
    <section
      className="flex flex-col gap-3 rounded-[22px] chunky-card bg-ink p-4 text-cream"
      data-testid="player-card"
      aria-busy={!result}
    >
      <div className="flex items-center gap-3">
        <Link
          href="/profile"
          className="relative shrink-0"
          aria-label={tp("title")}
        >
          <FramedAvatar
            color={profile?.avatarColor ?? "#FFC93C"}
            letter={profile ? name.trim().charAt(0) : ""}
            frame={shop?.equipped.frame ?? null}
            size={56}
          />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="min-w-0 text-lg font-bold">
            <span
              dir="auto"
              className="inline-block max-w-full truncate align-bottom"
            >
              {result ? name : "…"}
            </span>
          </span>
          <span className="text-xs text-sunflower">
            {profile?.isGuest === false ? t("accountSaved") : t("guestPlaying")}
          </span>
        </div>
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center rounded-full bg-cream px-3 text-ink"
          aria-label={ts("balanceLabel", {
            count: shop ? formatNumber(shop.tokens, locale) : "…",
          })}
          data-testid="token-balance"
        >
          <TokenAmount value={shop ? formatNumber(shop.tokens, locale) : "…"} />
        </Link>
        <LevelBadge xp={xp} size={52} />
      </div>
      <XpBar xp={xp} tone="dark" />
      <Link
        href="/leagues"
        className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-cream/10 px-3 font-bold ring-1 ring-cream/30"
        data-testid="home-league"
      >
        <TierBadge tier={inLeague ? league.tier : null} size={24} />
        <span className="flex-1">{tl("homeLink")}</span>
        <span className="text-sm text-sunflower">
          {inLeague
            ? league.myRank
              ? tl("myRank", {
                  rank: formatNumber(league.myRank, locale),
                  total: formatNumber(league.standings.length, locale),
                })
              : tl(`tiers.${tierName(league.tier)}`)
            : ""}
        </span>
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="flip-rtl"
          aria-hidden="true"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>
      <Link
        href="/cup"
        className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-cream/10 px-3 font-bold ring-1 ring-cream/30"
        data-testid="home-cup"
      >
        <CupIcon size={24} />
        <span className="flex-1">{tcup("link")}</span>
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="flip-rtl"
          aria-hidden="true"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>
      {profile?.isGuest !== false && (
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-between gap-2 rounded-[14px] bg-sunflower px-4 font-bold text-ink chunky"
          data-testid="save-progress"
        >
          <span>{t("saveProgress")}</span>
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="flip-rtl"
            aria-hidden="true"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
      )}
    </section>
  );
}
