import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { GameArt, type GameArtKind } from "./GameArt";

const tones = {
  sunflower: "bg-sunflower text-ink",
  chair: "bg-chair text-ink",
  tomato: "bg-tomato text-cream",
  ink: "bg-ink text-cream",
  paper: "bg-paper text-ink",
} as const;

type Props = {
  name: string;
  meta: string;
  tag: string;
  tone: keyof typeof tones;
  href?: string;
  /** Shown instead of the link when the game isn't playable yet. */
  disabled?: boolean;
  extra?: ReactNode;
  art?: GameArtKind;
};

/** A game in the Play hub list: a link card, or a dimmed card when it's coming soon. */
export function GameCard({ name, meta, tag, tone, href, disabled, extra, art }: Props) {
  const body = (
    <>
      {art && (
        <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-[18px] border-2 border-ink bg-cream">
          <GameArt kind={art} size={56} />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="display-text text-2xl">{name}</span>
        <span className="text-sm">{meta}</span>
        {extra}
      </div>
      <span className="shrink-0 rounded-full ink-border bg-cream px-3 py-1 text-sm font-bold text-ink">{tag}</span>
    </>
  );
  const cls = `flex items-center gap-3 rounded-[22px] p-3.5 ${tones[tone]}`;
  if (disabled || !href) {
    return (
      <div className={`${cls} ink-border opacity-60`} aria-disabled="true">
        {body}
      </div>
    );
  }
  return (
    <Link href={href} className={`${cls} chunky`}>
      {body}
    </Link>
  );
}
