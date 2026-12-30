"use client";

import { useLocale, useTranslations } from "next-intl";
import type { GroupDetail } from "@/lib/groups/api";
import { formatNumber } from "@/lib/i18n/digits";

/** The group's leaderboard: points from the group's nights, games played and titles won. */
export function GroupBoard({ group }: { group: GroupDetail }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const members = new Map(group.membersList.map((m) => [m.id, m]));
  const played = group.board.some((e) => e.rank !== null);
  return (
    <section aria-labelledby="group-board" className="flex flex-col gap-3" data-testid="group-board">
      <h3 id="group-board" className="display-text text-2xl">
        {t("boardTitle")}
      </h3>
      {!played ? (
        <p className="text-muted" data-testid="group-board-empty">
          {t("boardEmpty")}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {group.board.map((e) => {
            const m = members.get(e.profileId);
            const name = m?.name ?? t("noName");
            const top = e.rank === 1;
            return (
              <li
                key={e.profileId}
                className={`flex min-h-14 items-center gap-3 rounded-[18px] px-3 py-2 ${top ? "ink-border-thick bg-sunflower" : "ink-border bg-paper"}`}
                data-testid={`board-${m?.name ?? e.profileId}`}
                data-rank={e.rank ?? ""}
              >
                <span className="display-text w-8 shrink-0 text-center text-2xl" aria-label={e.rank ? t("boardRank", { rank: fmt(e.rank) }) : t("boardUnranked")}>
                  {e.rank ? fmt(e.rank) : "–"}
                </span>
                <span className="h-9 w-9 shrink-0 rounded-full ink-border" style={{ backgroundColor: m?.color ?? "#FFC93C" }} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold">
                    <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                      {name}
                    </span>
                  </span>
                  <span className="text-sm text-muted">
                    {t("boardStats", { games: e.games, gamesText: fmt(e.games), titles: e.titles, titlesText: fmt(e.titles) })}
                  </span>
                </span>
                <span className="display-text shrink-0 text-2xl" data-testid="board-points">
                  {t("boardPoints", { points: fmt(e.points) })}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
