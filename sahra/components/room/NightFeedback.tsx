"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button } from "@/components/ui";
import { FEEDBACK_COMMENT_MAX, RATINGS, type Rating } from "@/lib/game/feedback";
import type { NightView } from "@/lib/rooms/night";

const FACE: Record<Rating, "laughing" | "neutral" | "sad"> = { great: "laughing", ok: "neutral", meh: "sad" };

/** "How was the night?": three faces (each with its label) and an optional line, for the pilot team. */
export function NightFeedback({ code, night }: { code: string; night: NightView }) {
  const t = useTranslations("feedback");
  const [rating, setRating] = useState<Rating | null>(night.myFeedback?.rating ?? null);
  const [comment, setComment] = useState(night.myFeedback?.comment ?? "");
  const [sent, setSent] = useState(!!night.myFeedback);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const send = async () => {
    if (!rating) return;
    setBusy(true);
    setError(false);
    const r = await fetch(`/api/rooms/${code}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rating, comment: comment.trim() || null }),
    })
      .then((x) => x.json())
      .catch(() => null);
    setBusy(false);
    if (r?.ok) setSent(true);
    else setError(true);
  };

  return (
    <section className="flex flex-col gap-3 rounded-[24px] ink-border bg-paper p-4" aria-labelledby="night-feedback" data-testid="night-feedback">
      <h2 id="night-feedback" className="display-text text-3xl">
        {t("title")}
      </h2>
      <p className="text-muted">{t("body")}</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="night-feedback">
        {RATINGS.map((r) => {
          const on = rating === r;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setRating(r);
                setSent(false);
              }}
              data-testid={`rate-${r}`}
              className={`chunky flex min-h-28 flex-col items-center justify-center gap-1 rounded-[18px] px-1 py-2 font-bold ${on ? "bg-sunflower ink-border-thick" : "bg-cream ink-border"}`}
            >
              <Kassa mood={FACE[r]} size={52} animated={false} />
              <span className="text-center text-sm leading-tight">{t(r)}</span>
            </button>
          );
        })}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("comment")}
        <textarea
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setSent(false);
          }}
          maxLength={FEEDBACK_COMMENT_MAX}
          rows={2}
          dir="auto"
          placeholder={t("commentPlaceholder")}
          className="rounded-[14px] ink-border bg-cream px-3 py-2 text-base font-normal"
          data-testid="feedback-comment"
        />
      </label>
      <Button tone="tomato" size="lg" disabled={!rating || busy || sent} onClick={() => void send()} data-testid="feedback-send">
        {sent ? t("sent") : t("send")}
      </Button>
      {sent && (
        <p role="status" className="font-semibold" data-testid="feedback-thanks">
          {t("thanks")}
        </p>
      )}
      {error && (
        <p role="alert" className="font-semibold text-tomato">
          {t("error")}
        </p>
      )}
    </section>
  );
}
