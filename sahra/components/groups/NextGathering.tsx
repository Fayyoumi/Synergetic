"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { GroupSummary } from "@/lib/groups/api";
import { formatGathering } from "@/lib/groups/client";

/** The next gathering card (home): the soonest one across the player's groups. */
export function NextGathering({ group }: { group: GroupSummary & { nextGatheringAt: string } }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  return (
    <Link href={`/groups/${group.id}`} className="flex flex-col gap-1 rounded-[22px] chunky-card bg-sunflower p-4" data-testid="next-gathering">
      <span className="text-sm font-bold">{t("next")}</span>
      <span className="display-text text-2xl">
        {t("nextAt", { name: group.name, when: formatGathering(group.nextGatheringAt, locale) })}
      </span>
    </Link>
  );
}
