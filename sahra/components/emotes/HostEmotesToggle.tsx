"use client";

import { useTranslations } from "next-intl";

/** The host's on/off switch for stickers in this room. */
export function HostEmotesToggle({ enabled, onChange }: { enabled: boolean; onChange: (enabled: boolean) => void }) {
  const t = useTranslations("emotes");
  return (
    <button
      type="button"
      aria-pressed={enabled}
      onClick={() => onChange(!enabled)}
      className={`inline-flex min-h-14 items-center gap-2 rounded-full px-5 text-xl font-bold ${enabled ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
      data-testid="host-emotes-toggle"
    >
      {t("hostToggle", { state: enabled ? t("hostOn") : t("hostOff") })}
    </button>
  );
}
