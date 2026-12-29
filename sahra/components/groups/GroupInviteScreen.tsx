"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button, ButtonLink, SpeechBubble } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import type { GroupInvite } from "@/lib/groups/api";
import { groupsApi } from "@/lib/groups/client";
import { formatNumber } from "@/lib/i18n/digits";
import { groupError } from "./errors";

/** /groups/join/[token]: what the invite is for, and a join button. */
export function GroupInviteScreen({ token }: { token: string }) {
  const t = useTranslations("groups");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [invite, setInvite] = useState<GroupInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void groupsApi.invite(token).then((r) => (r.ok ? setInvite(r.invite) : setError(groupError(t, r.error))));
  }, [token, t]);

  const join = async () => {
    setBusy(true);
    const r = await groupsApi.act({ action: "join", token });
    setBusy(false);
    if (r.ok && r.groupId) router.push(`/groups/${r.groupId}`);
    else if (!r.ok) setError(groupError(t, r.error));
  };

  return (
    <div className="flex flex-col gap-5" data-testid="group-invite-screen">
      <div className="flex items-end gap-3">
        <Kassa mood={error ? "sad" : "cheeky"} size={96} label={tc("kassa")} />
        <SpeechBubble>
          {invite ? t("inviteBody", { name: invite.name }) : error ?? "…"}
        </SpeechBubble>
      </div>
      {invite && (
        <section className="flex flex-col gap-2 rounded-[22px] chunky-card bg-paper p-4">
          <h2 className="display-text text-3xl">
            <span dir="auto" className="inline-block max-w-full truncate align-bottom">
              {invite.name}
            </span>
          </h2>
          <p className="text-muted">{t("members", { count: invite.members, countText: formatNumber(invite.members, locale) })}</p>
        </section>
      )}
      {error && invite && (
        <p role="alert" className="font-semibold text-tomato" data-testid="group-error">
          {error}
        </p>
      )}
      {invite?.isMember ? (
        <>
          <p className="font-semibold">{t("alreadyMember")}</p>
          <ButtonLink href={`/groups/${invite.groupId}`} tone="sunflower" size="xl" block>
            {t("goToGroup")}
          </ButtonLink>
        </>
      ) : invite ? (
        <Button tone="tomato" size="xl" block disabled={busy || invite.full} onClick={() => void join()} data-testid="group-join">
          {invite.full ? t("errors.full") : t("join")}
        </Button>
      ) : error ? (
        <ButtonLink href="/" tone="sunflower" size="lg">
          {tc("home")}
        </ButtonLink>
      ) : null}
    </div>
  );
}
