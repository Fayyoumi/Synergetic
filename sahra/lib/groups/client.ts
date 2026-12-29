"use client";

import { useEffect, useState } from "react";
import { ensureGuestSession } from "@/lib/supabase/session";
import type { GroupAction, GroupActionResponse, GroupInviteResponse, GroupResponse, GroupsResponse, GroupSummary } from "./api";

async function call<T extends { ok: boolean }>(path: string, init?: RequestInit): Promise<T> {
  const s = await ensureGuestSession();
  if (s.status === "unconfigured") return { ok: false, error: "unconfigured" } as unknown as T;
  try {
    const res = await fetch(path, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
    return (await res.json()) as T;
  } catch {
    return { ok: false, error: "server_error" } as unknown as T;
  }
}

export const groupsApi = {
  list: () => call<GroupsResponse>("/api/groups"),
  get: (id: string) => call<GroupResponse>(`/api/groups/${id}`),
  invite: (token: string) => call<GroupInviteResponse>(`/api/groups/invite/${token}`),
  act: (action: GroupAction) => call<GroupActionResponse>("/api/groups", { method: "POST", body: JSON.stringify(action) }),
};

/** The player's groups (null while loading). */
export function useMyGroups(): [GroupSummary[] | null, (g: GroupSummary[]) => void] {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    void groupsApi.list().then((r) => alive && setGroups(r.ok ? r.groups : []));
    return () => {
      alive = false;
    };
  }, []);
  return [groups, setGroups];
}

/** "Fri 2 Jan, 8:00 pm" in Amman time, with Arabic-Indic digits in Arabic. */
export function formatGathering(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-arab" : "en-GB", {
    timeZone: "Asia/Amman",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
