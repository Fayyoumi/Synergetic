"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button, SpeechBubble } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { GROUP_NAME_MAX } from "@/lib/game/groups";
import { groupsApi, useMyGroups } from "@/lib/groups/client";
import { GroupRow } from "./GroupRow";
import { groupError } from "./errors";

/** /groups: make a group, see your groups. */
export function GroupsScreen() {
  const t = useTranslations("groups");
  const router = useRouter();
  const [groups] = useMyGroups();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await groupsApi.act({ action: "create", name });
    setBusy(false);
    if (r.ok && r.groupId) router.push(`/groups/${r.groupId}`);
    else if (!r.ok) setError(groupError(t, r.error));
  };

  return (
    <div className="flex flex-col gap-5" data-testid="groups-screen">
      <div className="flex items-end gap-3">
        <Kassa mood="laughing" size={84} />
        <SpeechBubble>{t("intro")}</SpeechBubble>
      </div>

      <form onSubmit={create} className="flex flex-col gap-3 rounded-[22px] chunky-card bg-paper p-4">
        <h2 className="display-text text-2xl">{t("createTitle")}</h2>
        <label className="flex flex-col gap-1 font-semibold">
          {t("nameLabel")}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={GROUP_NAME_MAX}
            placeholder={t("namePlaceholder")}
            dir="auto"
            className="min-h-12 rounded-[14px] ink-border bg-cream px-3 text-lg"
            data-testid="group-name"
          />
        </label>
        {error && (
          <p role="alert" className="font-semibold text-tomato" data-testid="group-error">
            {error}
          </p>
        )}
        <Button type="submit" tone="tomato" size="lg" disabled={busy || !name.trim()} data-testid="group-create">
          {t("create")}
        </Button>
      </form>

      <section aria-labelledby="my-groups" className="flex flex-col gap-3">
        <h2 id="my-groups" className="display-text text-2xl">
          {t("mine")}
        </h2>
        {!groups ? (
          <p className="text-muted">…</p>
        ) : groups.length ? (
          <ul className="flex flex-col gap-3">
            {groups.map((g) => (
              <GroupRow key={g.id} group={g} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t("none")}</p>
        )}
      </section>
    </div>
  );
}
