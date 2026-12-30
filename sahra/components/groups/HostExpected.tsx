"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { ExpectedView } from "@/lib/rooms/api";
import { formatNumber } from "@/lib/i18n/digits";

/**
 * TV lobby on a group's night: who said they're coming and hasn't joined yet, so the
 * host knows who to wait for. Refreshes when the group or the seats change.
 */
export function HostExpected({ code, groupId, seats }: { code: string; groupId: string | null; seats: number }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const [view, setView] = useState<ExpectedView>(null);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/rooms/${code}/expected`, { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => alive && setView(r.ok ? r.expected : null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code, groupId, seats]);

  if (!groupId || !view || (view.waiting.length === 0 && view.arrived === 0 && view.maybe === 0)) return null;
  return (
    <div className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4" data-testid="host-expected">
      <h3 className="display-text text-2xl">{view.waiting.length ? t("expectedTitle") : t("expectedAll")}</h3>
      {view.waiting.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {view.waiting.map((p, i) => (
            <li key={i} className="flex min-h-11 max-w-56 items-center gap-2 rounded-full ink-border bg-cream px-3 text-lg font-bold" data-testid="expected-person">
              <span className="h-6 w-6 shrink-0 rounded-full ink-border" style={{ backgroundColor: p.color }} aria-hidden="true" />
              <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                {p.name ?? t("noName")}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-lg text-muted" data-testid="expected-counts">
        {t("expectedCounts", { arrived: view.arrived, arrivedText: fmt(view.arrived), maybe: view.maybe, maybeText: fmt(view.maybe) })}
      </p>
    </div>
  );
}
