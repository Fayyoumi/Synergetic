"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { EMOTE_GAP_MS, availableEmotes, type Mood } from "@/lib/game/emotes";
import { ownedStickerPacks } from "@/lib/game/shop";
import { useShop } from "@/lib/shop/client";
import type { EmoteResponse } from "@/lib/rooms/api";
import { Sticker } from "./Sticker";

async function sendEmote(code: string, emote: string): Promise<EmoteResponse> {
  try {
    const res = await fetch(`/api/rooms/${code}/emote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ emote }),
    });
    return (await res.json()) as EmoteResponse;
  } catch {
    return { ok: false, error: "server_error" };
  }
}

/**
 * The phone's sticker button (bottom-end corner) and its tray. Shows only the stickers
 * allowed in tonight's mood; after sending, waits out the rate limit before the next one.
 */
export function EmoteTray({ code, mood, enabled }: { code: string; mood: Mood; enabled: boolean }) {
  const t = useTranslations("emotes");
  const ti = useTranslations("emotes.items");
  const shop = useShop();
  const [open, setOpen] = useState(false);
  const [cooling, setCooling] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!cooling) return;
    const id = setTimeout(() => setCooling(false), EMOTE_GAP_MS);
    return () => clearTimeout(id);
  }, [cooling]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 2500);
    return () => clearTimeout(id);
  }, [note]);

  if (!enabled) return null;
  const list = availableEmotes(mood, ownedStickerPacks(shop?.owned ?? []));

  const send = async (id: string) => {
    setCooling(true);
    setOpen(false);
    const r = await sendEmote(code, id);
    if (!r.ok) {
      setNote(r.error === "emote_too_fast" ? t("tooFast") : r.error === "emotes_off" ? t("off") : r.error === "emote_not_allowed" ? t("notAllowed") : null);
    }
  };

  return (
    <div className="fixed bottom-4 end-4 z-30 flex flex-col items-end gap-2" data-testid="emote-tray">
      {note && (
        <p role="status" className="rounded-[14px] border-2 border-ink bg-paper px-3 py-1 text-sm font-bold">
          {note}
        </p>
      )}
      {open && (
        <div id="emote-panel" className="anim-pop grid grid-cols-4 gap-2 rounded-[20px] border-2 border-b-[6px] border-ink bg-paper p-3" role="group" aria-label={t("trayLabel")}>
          {list.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => void send(e.id)}
              disabled={cooling}
              aria-label={t("send", { name: ti(e.id) })}
              className="rounded-[16px] transition-transform active:scale-90 disabled:opacity-40"
              data-testid={`emote-${e.id}`}
            >
              <Sticker id={e.id} size={56} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="emote-panel"
        aria-label={open ? t("close") : t("open")}
        onClick={() => setOpen((o) => !o)}
        className={`chunky flex h-14 w-14 items-center justify-center rounded-full ${open ? "bg-ink text-sunflower" : "bg-sunflower text-ink"} ${cooling ? "opacity-60" : ""}`}
        data-testid="emote-open"
      >
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8l-6 6H6a2 2 0 0 1-2-2z" fill={open ? "none" : "#FFFFFF"} />
          <path d="M14 20v-4a2 2 0 0 1 2-2h4" />
          <circle cx="9" cy="10" r="1" fill="currentColor" />
          <circle cx="15" cy="10" r="1" fill="currentColor" />
          <path d="M9 14c1.5 1.3 4.5 1.3 6 0" />
        </svg>
      </button>
    </div>
  );
}
