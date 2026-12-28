"use client";

import { useEffect, useState } from "react";
import { ensureGuestSession } from "@/lib/supabase/session";
import type { ShopCommand, ShopResponse, ShopState } from "./api";

/**
 * One shared copy of the player's shop state (tokens, items, what they wear), so the
 * home card, Kassa, the sticker tray and the shop screen all agree after a purchase.
 */
let current: ShopState | null = null;
let loading: Promise<ShopResponse> | null = null;
const listeners = new Set<(s: ShopState) => void>();

function publish(s: ShopState) {
  current = s;
  for (const l of listeners) l(s);
}

async function call(init?: RequestInit): Promise<ShopResponse> {
  const session = await ensureGuestSession();
  if (session.status !== "ok") return { ok: false, error: session.status === "unconfigured" ? "unconfigured" : "unauthenticated" };
  try {
    const r = (await (await fetch("/api/shop", { ...init, headers: { "content-type": "application/json" }, cache: "no-store" })).json()) as ShopResponse;
    if (r.ok) publish(r.shop);
    return r;
  } catch {
    return { ok: false, error: "server_error" };
  }
}

/** Loads the shop (and credits newly earned free tokens). Shared between callers. */
export function loadShop(force = false): Promise<ShopResponse> {
  if (!loading || force) loading = call();
  return loading;
}

export function shopAction(cmd: ShopCommand): Promise<ShopResponse> {
  return call({ method: "POST", body: JSON.stringify(cmd) });
}

/** The shared shop state; null while loading (or when the backend isn't configured). */
export function useShop(): ShopState | null {
  const [state, setState] = useState<ShopState | null>(current);
  useEffect(() => {
    listeners.add(setState);
    void loadShop();
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return state;
}
