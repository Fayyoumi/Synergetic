"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { RSVPS, type Rsvp } from "@/lib/game/rsvp";
import type { GroupSummary } from "@/lib/groups/api";
import { formatGathering, groupsApi } from "@/lib/groups/client";
import { formatNumber } from "@/lib/i18n/digits";

/**
 * The next gathering card (home): the soonest one across the player's groups, with
 * "Are you coming?" answered in one tap and how many said yes.
 */
export function NextGathering({ group, onGroups }: { group: GroupSummary & { nextGatheringAt: string }; onGroups: (g: GroupSummary[]) => void }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const pick = (answer: Rsvp) => {
    setBusy(true);
    void groupsApi
      .act({ action: "rsvp", id: group.id, answer })
      .then((r) => {
        if (r.ok) onGroups(r.groups);
      })
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-3 rounded-[22px] chunky-card bg-sunflower p-4" data-testid="next-gathering">
      <Link href={`/groups/${group.id}`} className="flex flex-col gap-1">
        <span className="text-sm font-bold">{t("next")}</span>
        <span className="display-text text-2xl">{t("nextAt", { name: group.name, when: formatGathering(group.nextGatheringAt, locale) })}</span>
      </Link>
      {group.rsvpOpen && (
        <div className="flex flex-col gap-2" data-testid="home-rsvp">
          <div role="radiogroup" aria-label={t("rsvpAsk")} className="grid grid-cols-3 gap-2">
            {RSVPS.map((a) => {
              const on = group.myRsvp === a;
              return (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={busy}
                  onClick={() => pick(a)}
                  className={`chunky min-h-11 rounded-[14px] px-2 text-sm font-bold ${on ? "ink-border-thick bg-ink text-cream" : "ink-border bg-paper"}`}
                  data-testid={`home-rsvp-${a}`}
                >
                  {on ? t("rsvpYours", { answer: t(`rsvp.${a}`) }) : t(`rsvp.${a}`)}
                </button>
              );
            })}
          </div>
          <p className="text-sm font-semibold" aria-live="polite" data-testid="home-rsvp-count">
            {t("rsvpGoing", { count: group.rsvpGoing, countText: formatNumber(group.rsvpGoing, locale) })}
          </p>
        </div>
      )}
    </div>
  );
}
