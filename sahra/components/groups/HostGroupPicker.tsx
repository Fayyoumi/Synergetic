"use client";

import { useTranslations } from "next-intl";
import type { RoomView } from "@/lib/rooms/api";
import { useMyGroups } from "@/lib/groups/client";

/** TV lobby: whose night is this? Shown only to a host who belongs to a group. */
export function HostGroupPicker({ group, onPick }: { group: RoomView["group"]; onPick: (groupId: string | null) => void }) {
  const t = useTranslations("groups");
  const [groups] = useMyGroups();
  if (!groups?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-wrap items-center gap-3">
        <span className="display-text text-3xl">{t("hostPick")}</span>
        <select
          value={group?.id ?? ""}
          onChange={(e) => onPick(e.target.value || null)}
          className="min-h-12 min-w-56 rounded-[16px] ink-border bg-paper px-3 text-xl font-bold"
          data-testid="host-group"
        >
          <option value="">{t("hostNone")}</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-lg text-muted">{t("hostHint")}</p>
    </div>
  );
}
