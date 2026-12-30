"use client";

import { useTranslations } from "next-intl";

/** A picture question's image, in a fixed 4:3 frame (no layout shift), with its credit. */
export function QuestionImage({ image, size = "phone" }: { image: { url: string; credit: string } | null; size?: "phone" | "tv" }) {
  const t = useTranslations("questionImage");
  if (!image) return null;
  return (
    <figure className={`flex flex-col gap-1 self-center ${size === "tv" ? "w-[min(100%,34rem)]" : "w-full max-w-[18rem]"}`} data-testid="question-image">
      <div className="aspect-[4/3] w-full overflow-hidden rounded-[20px] ink-border bg-paper">
        {/* eslint-disable-next-line @next/next/no-img-element -- images come from the storage bucket at their final size */}
        <img src={image.url} alt={t("alt")} className="size-full object-contain" decoding="async" />
      </div>
      <figcaption className="text-xs text-muted" dir="auto">
        {t("credit", { credit: image.credit })}
      </figcaption>
    </figure>
  );
}
