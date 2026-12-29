"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { GameArt } from "@/components/play/GameArt";
import type { GroupSummary } from "@/lib/groups/api";
import { formatNumber } from "@/lib/i18n/digits";

/** One group in a list: a link to its page. */
export function GroupRow({ group }: { group: GroupSummary }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  return (
    <li>
      <Link
        href={`/groups/${group.id}`}
        className="flex min-h-16 items-center gap-3 rounded-[20px] chunky bg-paper p-3"
        aria-label={t("open", { name: group.name })}
        data-testid={`group-${group.name}`}
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border-2 border-ink bg-cream">
          <GameArt kind="group" size={40} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="display-text text-2xl">
            <span dir="auto" className="inline-block max-w-full truncate align-bottom">
              {group.name}
            </span>
          </span>
          <span className="text-sm text-muted">
            {t("members", { count: group.members, countText: formatNumber(group.members, locale) })}
          </span>
        </span>
        {group.isOwner && <span className="rounded-full ink-border bg-sunflower px-3 py-1 text-sm font-bold">{t("owner")}</span>}
      </Link>
    </li>
  );
}
