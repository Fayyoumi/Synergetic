"use client";

import { useTranslations } from "next-intl";
import type { Floater } from "@/lib/game/emotes";
import type { Seat } from "@/lib/rooms/api";
import { Sticker } from "./Sticker";

/** Spreads stickers across a few lanes so they don't pile up on each other. */
function lane(key: string): number {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 5;
}

/**
 * Stickers popping up with the sender's name, in a band across the top-middle of the
 * screen (under the lights, beside the header), so they never cover a question, the
 * answers or anyone's connection badge. Never blocks taps. Screen readers hear the newest one.
 */
export function EmoteLayer({ floaters, seats, variant }: { floaters: readonly Floater[]; seats: readonly Seat[]; variant: "tv" | "phone" }) {
  const t = useTranslations("emotes");
  const ti = useTranslations("emotes.items");
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "";
  const last = floaters.at(-1);
  const tv = variant === "tv";
  return (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 z-40 ${tv ? "h-[150px]" : "h-[84px]"}`}
        data-testid="emote-layer"
      >
        {floaters.map((f) => (
          <span
            key={f.key}
            className="emote-float absolute bottom-0 flex flex-col items-center gap-0.5"
            style={{ insetInlineStart: `${(tv ? 24 : 30) + lane(f.key) * (tv ? 8 : 7)}%` }}
            data-testid="emote-floater"
            data-emote={f.emote}
          >
            <Sticker id={f.emote} size={tv ? 84 : 48} />
            <span className={`rounded-full border-2 border-ink bg-paper px-2 font-bold leading-tight ${tv ? "text-lg" : "text-[11px]"}`}>{nameOf(f.seatId)}</span>
          </span>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {last ? t("sentBy", { name: nameOf(last.seatId), emote: ti(last.emote) }) : ""}
      </p>
    </>
  );
}
