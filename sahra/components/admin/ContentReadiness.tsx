"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { AdminType } from "@/lib/admin/content";
import type { ReadinessRow, ReadinessState } from "@/lib/admin/readiness";
import { formatNumber } from "@/lib/i18n/digits";

type View = { rows: ReadinessRow[]; blocked: number; ready: number };

const STATE_CLASS: Record<ReadinessState, string> = {
  ready: "bg-chair text-ink",
  can_start: "bg-sunflower text-ink",
  blocked: "bg-tomato text-cream",
};

/**
 * Admin: is the content ready for the pilot? One row per game with the approved Arabic
 * content against its minimum and target; tapping a row opens that content's drafts.
 * `refresh` changes after every review action so the numbers stay current.
 */
export function ContentReadiness({ refresh, onPick }: { refresh: number; onPick: (type: AdminType) => void }) {
  const t = useTranslations("admin.ready");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch("/api/admin/readiness", { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => alive && r.ok && setView(r.readiness))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [refresh]);

  return (
    <section aria-labelledby="ready-h" className="flex flex-col gap-3 rounded-[20px] ink-border bg-paper p-4" data-testid="readiness" aria-busy={!view}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ready-h" className="display-text text-2xl">
          {t("title")}
        </h2>
        <p className="font-bold" data-testid="readiness-verdict">
          {!view ? "…" : view.blocked ? t("verdictBlocked", { count: view.blocked, countText: fmt(view.blocked) }) : t("verdictOk")}
        </p>
      </div>
      <p className="text-sm text-muted">{t("hint")}</p>
      <ul className="flex flex-col gap-2">
        {(view?.rows ?? []).map((r) => (
          <li key={r.key}>
            <button
              type="button"
              onClick={() => onPick(r.type)}
              className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[16px] ink-border bg-cream p-3 text-start"
              data-testid={`ready-${r.key}`}
              data-state={r.state}
            >
              <span className={`rounded-full px-3 py-1 text-sm font-bold ink-border ${STATE_CLASS[r.state]}`}>{t(`state.${r.state}`)}</span>
              <span className="font-bold">{t(`games.${r.key}`)}</span>
              <span className="ms-auto text-sm">
                <bdi>{t("approved", { approved: fmt(r.approved), good: fmt(r.good) })}</bdi>
                {r.min > 0 && r.state === "blocked" && <> · <bdi>{t("min", { min: fmt(r.min) })}</bdi></>}
                {r.drafts > 0 && <> · <bdi>{t("drafts", { count: r.drafts, countText: fmt(r.drafts) })}</bdi></>}
                {r.optional && <> · {t("optional")}</>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
