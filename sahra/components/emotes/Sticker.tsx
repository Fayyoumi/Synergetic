"use client";

import { useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { emoteById, type EmoteTone } from "@/lib/game/emotes";

const TONES: Record<EmoteTone, string> = {
  sunflower: "bg-sunflower text-ink",
  chair: "bg-chair text-ink",
  tomato: "bg-tomato text-cream",
  paper: "bg-paper text-ink",
  ink: "bg-ink text-sunflower",
  cream: "bg-cream text-ink",
};

/** One flat sticker: an Arabic word (from messages) or a Kassa face, in a chunky ink tile. */
export function Sticker({ id, size = 56, className }: { id: string; size?: number; className?: string }) {
  const t = useTranslations("emotes.items");
  const e = emoteById(id);
  if (!e) return null;
  return (
    <span
      className={`display-text inline-flex shrink-0 items-center justify-center rounded-[16px] border-2 border-ink text-center leading-none ${TONES[e.tone]} ${className ?? ""}`}
      style={{ width: size, height: size, borderBottomWidth: Math.max(4, size / 12), fontSize: size * 0.27 }}
      aria-hidden="true"
    >
      {e.kind === "kassa" && e.face ? (
        <Kassa mood={e.face} size={size * 0.78} animated={false} />
      ) : e.tone === "tomato" ? (
        // Small cream text on tomato is under 4.5:1, so the word sits on a cream label.
        <span className="rounded-[6px] bg-cream px-[0.2em] py-[0.15em] text-ink">{t(id)}</span>
      ) : (
        t(id)
      )}
    </span>
  );
}
