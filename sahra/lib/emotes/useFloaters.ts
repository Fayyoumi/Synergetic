"use client";

import { useEffect, useState } from "react";
import { EMOTE_SHOW_MS, expireFloaters, pushFloater, type Floater } from "@/lib/game/emotes";

/** Stickers on screen: add from broadcasts, expire on their own. */
export function useFloaters() {
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const busy = floaters.length > 0;
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setFloaters((list) => expireFloaters(list, Date.now())), 400);
    return () => clearInterval(id);
  }, [busy]);
  const add = (key: string, seatId: string, emote: string) =>
    setFloaters((list) => pushFloater(list, { key, seatId, emote, at: Date.now() }, Date.now()));
  return { floaters, add, showMs: EMOTE_SHOW_MS };
}
