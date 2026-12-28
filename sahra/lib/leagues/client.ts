"use client";

import { useEffect, useState } from "react";
import { ensureGuestSession } from "@/lib/supabase/session";
import type { LeagueView } from "./api";

export async function fetchLeague(): Promise<LeagueView | null> {
  const session = await ensureGuestSession();
  if (session.status !== "ok") return null;
  try {
    const r = await (await fetch("/api/leagues", { cache: "no-store" })).json();
    return r.ok ? (r.league as LeagueView) : null;
  } catch {
    return null;
  }
}

/** This week's league (null while loading or when unavailable). Pass a key to re-fetch. */
export function useLeague(key: unknown = 0): { league: LeagueView | null; loaded: boolean } {
  const [state, setState] = useState<{ league: LeagueView | null; loaded: boolean }>({ league: null, loaded: false });
  useEffect(() => {
    let alive = true;
    void fetchLeague().then((league) => alive && setState({ league, loaded: true }));
    return () => {
      alive = false;
    };
  }, [key]);
  return state;
}
