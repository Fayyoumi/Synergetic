"use client";

import { useLocale, useTranslations } from "next-intl";
import { RSVPS, type Rsvp } from "@/lib/game/rsvp";
import type { GroupDetail } from "@/lib/groups/api";
import { formatNumber } from "@/lib/i18n/digits";

const TONE: Record<Rsvp, string> = { going: "bg-chair text-ink", maybe: "bg-sunflower text-ink", no: "bg-cream text-ink" };

/** "Who's coming?": three choices for the next gathering, and the group's counts. */
export function RsvpPicker({ rsvp, onPick, busy }: { rsvp: GroupDetail["rsvp"]; onPick: (a: Rsvp) => void; busy: boolean }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  return (
    <div className="flex flex-col gap-2" data-testid="rsvp">
      <span className="font-bold" id="rsvp-label">
        {t("rsvpAsk")}
      </span>
      <div role="radiogroup" aria-labelledby="rsvp-label" className="grid grid-cols-3 gap-2">
        {RSVPS.map((a) => {
          const on = rsvp.mine === a;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => onPick(a)}
              className={`chunky min-h-12 rounded-[14px] px-2 font-bold ${on ? "ink-border-thick bg-sunflower" : "ink-border bg-paper"}`}
              data-testid={`rsvp-${a}`}
            >
              {t(`rsvp.${a}`)}
            </button>
          );
        })}
      </div>
      <p className="text-sm font-semibold" aria-live="polite" data-testid="rsvp-counts">
        {t("rsvpCounts", {
          going: rsvp.going,
          goingText: fmt(rsvp.going),
          maybe: rsvp.maybe,
          maybeText: fmt(rsvp.maybe),
          no: rsvp.no,
          noText: fmt(rsvp.no),
        })}
      </p>
    </div>
  );
}

/** A member's answer as a small labelled chip (never colour alone). */
export function RsvpChip({ answer }: { answer: Rsvp | null }) {
  const t = useTranslations("groups");
  if (!answer) return null;
  return <span className={`rounded-full ink-border px-3 py-1 text-sm font-bold ${TONE[answer]}`}>{t(`rsvp.${answer}`)}</span>;
}
