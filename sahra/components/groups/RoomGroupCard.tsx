"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import type { RoomView } from "@/lib/rooms/api";
import { groupsApi, useMyGroups } from "@/lib/groups/client";

/** Phone lobby: tonight is a group's night; join the group in one tap (never automatically). */
export function RoomGroupCard({ code, group }: { code: string; group: NonNullable<RoomView["group"]> }) {
  const t = useTranslations("groups");
  const [groups, setGroups] = useMyGroups();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const member = groups?.some((g) => g.id === group.id);
  return (
    <div className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-3" data-testid="room-group">
      <p className="font-semibold">{member ? t("roomJoined", { name: group.name }) : t("roomGroup", { name: group.name })}</p>
      {groups && !member && (
        <Button
          tone="sunflower"
          size="md"
          disabled={busy}
          data-testid="room-group-join"
          onClick={async () => {
            setBusy(true);
            const r = await groupsApi.act({ action: "join_room", code });
            setBusy(false);
            if (r.ok) setGroups(r.groups);
            else setError(true);
          }}
        >
          {t("roomJoin", { name: group.name })}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-tomato">
          {t("errors.generic")}
        </p>
      )}
    </div>
  );
}
