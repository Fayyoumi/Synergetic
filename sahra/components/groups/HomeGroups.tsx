"use client";

import { useTranslations } from "next-intl";
import { ButtonLink, Card } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { nextGathering } from "@/lib/game/groups";
import { useMyGroups } from "@/lib/groups/client";
import { GroupRow } from "./GroupRow";
import { NextGathering } from "./NextGathering";

const SHOWN = 3;

/** Home: the next gathering (if any) and the player's groups. */
export function HomeGroups() {
  const t = useTranslations("groups");
  const th = useTranslations("home");
  const [groups, setGroups] = useMyGroups();
  if (!groups) {
    return (
      <Card className="min-h-20" >
        <p className="text-muted" aria-busy="true">…</p>
      </Card>
    );
  }
  const next = nextGathering(groups, new Date());
  if (!groups.length) {
    return (
      <Card className="flex min-h-20 flex-col items-start gap-3">
        <p className="text-muted">{th("groupsEmpty")}</p>
        <ButtonLink href="/groups" tone="tomato" size="md" data-testid="make-group">
          {t("makeOne")}
        </ButtonLink>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-3" data-testid="home-groups">
      {next && <NextGathering group={next} onGroups={setGroups} />}
      <ul className="flex flex-col gap-3">
        {groups.slice(0, SHOWN).map((g) => (
          <GroupRow key={g.id} group={g} />
        ))}
      </ul>
      <Link href="/groups" className="inline-flex min-h-11 items-center self-start font-bold underline underline-offset-4">
        {t("all")}
      </Link>
    </div>
  );
}
