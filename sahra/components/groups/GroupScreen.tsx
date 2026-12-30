"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button, ButtonLink, Card } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { ammanLocalToIso, GROUP_NAME_MAX, isoToAmmanLocal } from "@/lib/game/groups";
import type { GroupAction, GroupDetail } from "@/lib/groups/api";
import { formatGathering, groupsApi } from "@/lib/groups/client";
import { formatNumber } from "@/lib/i18n/digits";
import { groupError } from "./errors";
import { GroupBoard } from "./GroupBoard";
import { RsvpChip, RsvpPicker } from "./RsvpPicker";

/** /groups/[id]: the next gathering, the invite link, members and the group's titles. */
export function GroupScreen({ id }: { id: string }) {
  const t = useTranslations("groups");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const fmt = (n: number) => formatNumber(n, locale);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [when, setWhen] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);

  const load = () =>
    groupsApi.get(id).then((r) => {
      if (r.ok) {
        setGroup(r.group);
        setWhen((w) => w || (r.group.nextGatheringAt ? isoToAmmanLocal(r.group.nextGatheringAt) : ""));
      } else setMissing(true);
    });
  useEffect(() => {
    void groupsApi.get(id).then((r) => {
      if (r.ok) {
        setGroup(r.group);
        setWhen((w) => w || (r.group.nextGatheringAt ? isoToAmmanLocal(r.group.nextGatheringAt) : ""));
      } else setMissing(true);
    });
  }, [id]);

  const act = async (action: GroupAction) => {
    setError(null);
    const r = await groupsApi.act(action);
    if (!r.ok) {
      setError(groupError(t, r.error));
      return false;
    }
    if (action.action === "leave" || action.action === "delete") router.push("/groups");
    else await load();
    return true;
  };

  if (missing) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-testid="group-missing">
        <Kassa mood="sad" size={110} label={tc("kassa")} />
        <p className="text-lg font-semibold">{t("errors.not_found")}</p>
        <ButtonLink href="/groups" tone="sunflower" size="lg">
          {t("title")}
        </ButtonLink>
      </div>
    );
  }

  // Shown only once the group has loaded, so always on the client.
  const inviteUrl = group ? `${window.location.origin}${locale === "en" ? "/en" : ""}/groups/join/${group.inviteToken}` : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link is on screen to copy by hand */
    }
  };
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <div className="flex flex-col gap-5" data-testid="group-screen" aria-busy={!group}>
      <section className="flex flex-col gap-2 rounded-[22px] chunky-card bg-ink p-4 text-cream">
        {renaming !== null ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act({ action: "rename", id, name: renaming })) setRenaming(null);
            }}
          >
            <label className="flex flex-col gap-1 font-semibold">
              {t("nameLabel")}
              <input
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                maxLength={GROUP_NAME_MAX}
                dir="auto"
                className="min-h-12 rounded-[14px] ink-border bg-cream px-3 text-lg text-ink"
                data-testid="group-rename-input"
              />
            </label>
            <div className="flex gap-2">
              <Button type="submit" tone="sunflower" size="md" data-testid="group-rename-save">
                {tc("save")}
              </Button>
              <Button tone="paper" size="md" onClick={() => setRenaming(null)}>
                {tc("cancel")}
              </Button>
            </div>
          </form>
        ) : (
          <h2 className="display-text text-4xl" data-testid="group-title">
            <span dir="auto" className="inline-block max-w-full truncate align-bottom">
              {group?.name ?? "…"}
            </span>
          </h2>
        )}
        <p className="text-sm text-sunflower">
          {group
            ? `${t("members", { count: group.members, countText: fmt(group.members) })} · ${t("nights", { count: group.nights, countText: fmt(group.nights) })}`
            : " "}
        </p>
        {group?.isOwner && renaming === null && (
          <button type="button" className="min-h-11 self-start font-bold underline underline-offset-4" onClick={() => setRenaming(group.name)}>
            {t("rename")}
          </button>
        )}
      </section>

      {error && (
        <p role="alert" className="font-semibold text-tomato" data-testid="group-error">
          {error}
        </p>
      )}

      <Card chunky className="flex flex-col gap-3">
        <h3 className="display-text text-2xl">{t("next")}</h3>
        <p className="font-semibold" data-testid="group-next">
          {group ? (group.nextGatheringAt ? formatGathering(group.nextGatheringAt, locale) : t("noNext")) : "…"}
        </p>
        {group?.rsvp.open && (
          <RsvpPicker
            rsvp={group.rsvp}
            busy={rsvpBusy}
            onPick={(answer) => {
              setRsvpBusy(true);
              void act({ action: "rsvp", id, answer }).finally(() => setRsvpBusy(false));
            }}
          />
        )}
        {group?.nextGatheringAt && (
          <a
            href={`/api/groups/${id}/calendar?locale=${locale}`}
            download
            className="chunky inline-flex min-h-11 items-center self-start rounded-[14px] ink-border bg-paper px-4 font-bold"
            data-testid="group-calendar"
          >
            {t("calendarAdd")}
          </a>
        )}
        {group?.isOwner && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const at = ammanLocalToIso(when);
              if (at) void act({ action: "schedule", id, at });
            }}
          >
            <label className="flex flex-col gap-1 font-semibold">
              {t("setNext")}
              <input
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                className="min-h-12 rounded-[14px] ink-border bg-cream px-3 text-lg"
                data-testid="group-when"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" tone="sunflower" size="md" disabled={!when} data-testid="group-schedule">
                {t("saveNext")}
              </Button>
              {group.nextGatheringAt && (
                <Button
                  tone="paper"
                  size="md"
                  onClick={async () => {
                    if (await act({ action: "schedule", id, at: null })) setWhen("");
                  }}
                >
                  {t("clearNext")}
                </Button>
              )}
            </div>
          </form>
        )}
      </Card>

      <section className="flex flex-col gap-3 rounded-[22px] chunky-card bg-chair p-4" aria-labelledby="group-prompts">
        <h3 id="group-prompts" className="display-text text-2xl">
          {t("promptsTitle")}
        </h3>
        <p>{t("promptsBody")}</p>
        <ButtonLink href={`/groups/${id}/prompts`} tone="sunflower" size="md" className="self-start" data-testid="group-prompts-link">
          {t("promptsCta")}
        </ButtonLink>
      </section>

      <Card className="flex flex-col gap-3">
        <h3 className="display-text text-2xl">{t("invite")}</h3>
        <p className="text-sm text-muted">{t("inviteHint")}</p>
        <p dir="ltr" className="break-all rounded-[14px] ink-border bg-cream p-3 text-sm" data-testid="group-invite">
          {group ? inviteUrl : "…"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button tone="sunflower" size="md" onClick={() => void copy()} disabled={!group} aria-live="polite">
            {copied ? t("copied") : t("copy")}
          </Button>
          {canShare && group && (
            <Button
              tone="paper"
              size="md"
              onClick={() => void navigator.share({ title: group.name, text: t("shareText", { name: group.name }), url: inviteUrl }).catch(() => {})}
            >
              {t("share")}
            </Button>
          )}
          <ButtonLink href={`/groups/${id}/card`} tone="paper" size="md" data-testid="group-card-link">
            {t("cardLink")}
          </ButtonLink>
        </div>
      </Card>

      <section aria-labelledby="group-members" className="flex flex-col gap-3">
        <h3 id="group-members" className="display-text text-2xl">
          {t("membersTitle")}
        </h3>
        <ul className="flex flex-col gap-2" data-testid="group-members">
          {group?.membersList.map((m) => (
            <li key={m.id} className="flex min-h-14 items-center gap-3 rounded-[18px] ink-border bg-paper px-3 py-2" data-testid={`member-${m.name ?? m.id}`}>
              <span className="h-9 w-9 shrink-0 rounded-full ink-border" style={{ backgroundColor: m.color }} aria-hidden="true" />
              <span className="flex min-w-0 flex-1 items-center gap-2 font-bold">
                <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                  {m.name ?? t("noName")}
                </span>
              </span>
              {group.rsvp.open && <RsvpChip answer={m.rsvp} />}
              {m.isMe && <span className="text-sm text-muted">{t("you")}</span>}
              {m.isOwner && <span className="rounded-full ink-border bg-sunflower px-3 py-1 text-sm font-bold">{t("owner")}</span>}
              {group.isOwner && !m.isMe && (
                <button
                  type="button"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full ink-border bg-cream text-xl font-bold"
                  aria-label={t("remove", { name: m.name ?? t("noName") })}
                  data-testid={`remove-member-${m.name ?? m.id}`}
                  onClick={() => void act({ action: "remove_member", id, profileId: m.id })}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {group && <GroupBoard group={group} />}

      <section aria-labelledby="group-titles" className="flex flex-col gap-3">
        <h3 id="group-titles" className="display-text text-2xl">
          {t("titlesTitle")}
        </h3>
        {group && !group.titles.length ? (
          <p className="text-muted">{t("noTitles")}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="group-titles">
            {group?.titles.map((ti, i) => (
              <li key={i} className="flex flex-col rounded-[18px] ink-border bg-paper px-3 py-2">
                <span className="display-text text-xl">{ti.title}</span>
                <span className="text-sm text-muted">
                  <span dir="auto">{ti.name}</span> · {new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-arab" : "en-GB", { timeZone: "Asia/Amman", day: "numeric", month: "long" }).format(new Date(ti.at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="group-memories" className="flex flex-col gap-3">
        <h3 id="group-memories" className="display-text text-2xl">
          {t("memoriesTitle")}
        </h3>
        {group && !group.memories.length ? (
          <p className="text-muted">{t("noMemories")}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="group-memories">
            {group?.memories.map((m, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-[18px] ink-border bg-paper px-3 py-2">
                <span className="text-sm text-muted" dir="auto">
                  {m.prompt}
                </span>
                <span className="display-text text-xl" dir="auto">
                  {m.answer}
                </span>
                <span className="text-sm font-semibold">
                  <span dir="auto">{m.name}</span> · {new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-arab" : "en-GB", { timeZone: "Asia/Amman", day: "numeric", month: "long" }).format(new Date(m.at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {group && (
        <div className="flex flex-col gap-2">
          <ConfirmButton label={t("leave")} sure={t("confirmLeave")} testId="group-leave" onConfirm={() => void act({ action: "leave", id })} />
          {group.isOwner && (
            <ConfirmButton label={t("delete")} sure={t("confirmDelete")} testId="group-delete" onConfirm={() => void act({ action: "delete", id })} />
          )}
        </div>
      )}
    </div>
  );
}

/** Two taps: the first asks "sure?". */
function ConfirmButton({ label, sure, testId, onConfirm }: { label: string; sure: string; testId: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <Button tone="tomato" size="md" onClick={onConfirm} data-testid={`${testId}-confirm`}>
      {sure}
    </Button>
  ) : (
    <Button tone="paper" size="md" onClick={() => setAsking(true)} data-testid={testId}>
      {label}
    </Button>
  );
}
