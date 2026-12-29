"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button, SpeechBubble } from "@/components/ui";
import type { CupResponse, CupView } from "@/lib/cup/api";
import { COUNTRIES, MIN_ACTIVE, type Country } from "@/lib/game/countryCup";
import { timeLeft } from "@/lib/game/leagues";
import { formatNumber } from "@/lib/i18n/digits";
import { ensureGuestSession } from "@/lib/supabase/session";
import { CupIcon } from "./CupIcon";

async function cupCall(init?: RequestInit): Promise<CupResponse> {
  const s = await ensureGuestSession();
  if (s.status === "unconfigured") return { ok: false, error: "unconfigured" };
  try {
    return (await (await fetch("/api/cup", { ...init, headers: { "content-type": "application/json" } })).json()) as CupResponse;
  } catch {
    return { ok: false, error: "server_error" };
  }
}

/** The weekly country cup: pick your country, see how the countries stand (per-country totals only). */
export function CupScreen() {
  const t = useTranslations("cup");
  const tl = useTranslations("leagues");
  const tc = useTranslations("countries");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [cup, setCup] = useState<CupView | null>(null);
  const [pick, setPick] = useState<Country | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void cupCall().then((r) => {
      if (r.ok) {
        setCup(r.cup);
        setPick((p) => p || r.cup.myCountry || "");
      }
    });
  }, []);

  const save = async () => {
    if (!pick || busy) return;
    setBusy(true);
    setError(null);
    const r = await cupCall({ method: "PATCH", body: JSON.stringify({ country: pick }) });
    setBusy(false);
    if (r.ok) setCup(r.cup);
    else setError(r.error === "locked" ? t("locked") : t("error"));
  };

  const left = cup ? timeLeft(new Date(cup.endsAt), new Date()) : null;
  const sorted = [...COUNTRIES].sort((a, b) => tc(a).localeCompare(tc(b), locale));
  const ranked = cup?.standings.filter((s) => s.rank !== null) ?? [];
  const waiting = cup?.standings.filter((s) => s.rank === null) ?? [];

  return (
    <div className="flex flex-col gap-4" data-testid="cup-screen">
      <div className="flex items-end gap-3">
        <Kassa mood="cheeky" size={84} />
        <SpeechBubble>{t("intro")}</SpeechBubble>
      </div>

      <section className="flex items-center gap-4 rounded-[22px] chunky-card bg-ink p-4 text-cream" aria-busy={!cup}>
        <CupIcon size={68} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="display-text text-3xl">{t("title")}</h2>
          <p className="text-sm text-sunflower">
            {left ? (left.days > 0 ? tl("endsIn", { days: fmt(left.days), hours: fmt(left.hours) }) : tl("endsInHours", { hours: fmt(left.hours) })) : "…"}
          </p>
          <p className="text-sm font-bold" data-testid="cup-mine">
            {cup?.myCountry ? `${t("myCountry", { country: tc(cup.myCountry) })} · ${t("myXp", { xp: fmt(cup.myXp) })}` : " "}
          </p>
        </div>
      </section>

      {cup?.lastWinner && (
        <p className="anim-pop self-start rounded-full ink-border bg-sunflower px-4 py-1 font-bold" data-testid="cup-last">
          {t("lastWinner", { country: tc(cup.lastWinner) })}
        </p>
      )}

      <form
        className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h3 className="font-bold">{t("pickTitle")}</h3>
        <p className="text-sm">{t("pickHint")}</p>
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="cup-country">
            {t("pickLabel")}
          </label>
          <select
            id="cup-country"
            value={pick}
            onChange={(e) => setPick(e.target.value as Country)}
            disabled={!!cup?.lockedUntil}
            className="min-h-12 min-w-0 flex-1 rounded-[14px] ink-border bg-cream px-3 text-lg"
            data-testid="cup-select"
          >
            <option value="">{t("pickNone")}</option>
            {sorted.map((c) => (
              <option key={c} value={c}>
                {tc(c)}
              </option>
            ))}
          </select>
          <Button tone="sunflower" size="md" type="submit" disabled={busy || !pick || pick === cup?.myCountry || !!cup?.lockedUntil} data-testid="cup-save">
            {t("save")}
          </Button>
        </div>
        {(error || cup?.lockedUntil) && (
          <p role="alert" className="text-sm font-bold" data-testid="cup-locked">
            {error ?? t("locked")}
          </p>
        )}
      </form>

      <section aria-labelledby="cup-standings" className="flex flex-col gap-2">
        <h3 id="cup-standings" className="display-text text-2xl">
          {t("title")}
        </h3>
        {cup && cup.standings.length === 0 && <p className="text-muted">{t("empty")}</p>}
        <ol className="flex flex-col gap-2" data-testid="cup-standings">
          {ranked.map((s) => {
            const me = s.country === cup?.myCountry;
            return (
              <li
                key={s.country}
                className={`flex items-center gap-3 rounded-[18px] px-4 py-3 ${s.rank === 1 ? "chunky-card bg-sunflower" : me ? "ink-border-thick bg-cream" : "ink-border bg-paper"}`}
                data-testid={`cup-row-${s.country}`}
              >
                <span className="display-text w-8 text-center text-2xl">{fmt(s.rank!)}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold">
                    {tc(s.country)}
                    {me && <span className="ms-2 rounded-full bg-ink px-2 text-xs text-cream">{t("you")}</span>}
                  </span>
                  <span className="text-sm">{t("players", { count: s.players, countText: fmt(s.players) })}</span>
                </span>
                <span className="display-text text-xl" data-testid={`cup-avg-${s.country}`}>
                  {t("average", { average: fmt(s.average) })}
                </span>
              </li>
            );
          })}
        </ol>
        {waiting.length > 0 && (
          <ul className="flex flex-col gap-2" data-testid="cup-waiting">
            {waiting.map((s) => (
              <li key={s.country} className="flex items-center justify-between gap-3 rounded-[18px] border-2 border-dashed border-ink bg-paper px-4 py-2 text-sm" data-testid={`cup-row-${s.country}`}>
                <span className="font-bold">{tc(s.country)}</span>
                <span>
                  {t("players", { count: s.players, countText: fmt(s.players) })} · {t("waiting", { min: fmt(MIN_ACTIVE) })}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">{t("rules")}</p>
      </section>
    </div>
  );
}
