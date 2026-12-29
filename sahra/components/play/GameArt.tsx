/**
 * Flat illustrations for each game card (ink outlines, brand fills, no gradients).
 * Decorative: the card's text names the game.
 */

export type GameArtKind = "trivia" | "daily" | "sudden" | "nameAll" | "mapQuiz" | "teamTrivia" | "charades" | "whoAmongUs" | "mafia" | "knowMe" | "bluff" | "whoWrote" | "solo" | "group";

const INK = "#2B1B17";
const S = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

const art: Record<GameArtKind, React.ReactNode> = {
  // A speech bubble with a big question mark.
  trivia: (
    <>
      <path d="M10 14h44a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H30l-12 10v-10h-8a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="#FFFFFF" {...S} />
      <path d="M26 27a6 6 0 1 1 9 5c-2 1-3 2-3 5" fill="none" {...S} strokeWidth={4} />
      <circle cx="32" cy="43" r="2.5" fill={INK} />
    </>
  ),
  // A calendar page with a star.
  daily: (
    <>
      <rect x="8" y="12" width="48" height="46" rx="7" fill="#FFFFFF" {...S} />
      <path d="M8 24h48" {...S} />
      <rect x="8" y="12" width="48" height="12" rx="6" fill="#E8412C" {...S} />
      <path d="M20 7v10M44 7v10" {...S} />
      <path d="M32 30l3.5 7 7.5 1-5.5 5 1.5 7.5-7-4-7 4 1.5-7.5-5.5-5 7.5-1z" fill="#FFC93C" {...S} />
    </>
  ),
  // A lightning bolt in a heart.
  sudden: (
    <>
      <path d="M32 56S8 42 8 25a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 17-24 31-24 31z" fill="#FFFFFF" {...S} />
      <path d="M35 16l-11 18h9l-4 16 13-20h-9z" fill="#FFC93C" {...S} />
    </>
  ),
  // A list with ticks and a clock.
  nameAll: (
    <>
      <rect x="8" y="8" width="38" height="48" rx="6" fill="#FFFFFF" {...S} />
      <path d="M16 20h4M16 31h4M16 42h4M25 20h13M25 31h13M25 42h9" {...S} />
      <circle cx="46" cy="44" r="12" fill="#FFC93C" {...S} />
      <path d="M46 37v7l5 3" {...S} />
    </>
  ),
  // Two glasses: tea and coffee.
  teamTrivia: (
    <>
      <path d="M8 22h18l-2 30H10z" fill="#FFFFFF" {...S} />
      <path d="M9 32h16l-1.5 20h-13z" fill="#D9541E" {...S} />
      <path d="M36 26h22v18a11 11 0 0 1-22 0z" fill="#FFFFFF" {...S} />
      <path d="M58 30h2a5 5 0 0 1 0 10h-2" fill="none" {...S} />
      <path d="M37 33h20v11a10 10 0 0 1-20 0z" fill="#6B5147" {...S} />
      <path d="M14 16c-2-3 2-5 0-8M20 16c-2-3 2-5 0-8M44 20c-2-3 2-5 0-8M50 20c-2-3 2-5 0-8" fill="none" {...S} strokeWidth={2.5} />
    </>
  ),
  // A theatre mask with a finger over its lips.
  charades: (
    <>
      <path d="M10 12c14 6 30 6 44 0v20c0 15-10 26-22 26S10 47 10 32z" fill="#FFFFFF" {...S} />
      <path d="M19 27q4-4 8 0M37 27q4-4 8 0" fill="none" {...S} />
      <path d="M24 42q8 5 16 0" fill="none" {...S} />
      <rect x="29" y="34" width="6" height="18" rx="3" fill="#FFC93C" {...S} />
    </>
  ),
  // A magnifying glass over three heads.
  whoAmongUs: (
    <>
      <circle cx="14" cy="40" r="7" fill="#FFFFFF" {...S} />
      <circle cx="50" cy="40" r="7" fill="#FFFFFF" {...S} />
      <path d="M4 58c1-6 5-9 10-9s9 3 10 9M40 58c1-6 5-9 10-9s9 3 10 9" fill="none" {...S} />
      <circle cx="32" cy="26" r="13" fill="#FFC93C" {...S} />
      <circle cx="32" cy="26" r="7" fill="#FFFFFF" {...S} />
      <path d="M41 35l8 8" {...S} strokeWidth={5} />
    </>
  ),
  // The hot seat (a chair) with a thought bubble holding a heart.
  knowMe: (
    <>
      <path d="M18 34h22v8H18z" fill="#12A6A0" {...S} />
      <path d="M18 34V18M22 42v14M36 42v14" fill="none" {...S} />
      <circle cx="44" cy="16" r="12" fill="#FFFFFF" {...S} />
      <circle cx="33" cy="30" r="3" fill="#FFFFFF" {...S} />
      <path d="M44 23c-6-4-8-7-6-10 2-2 5-1 6 1 1-2 4-3 6-1 2 3 0 6-6 10z" fill="#E8412C" {...S} strokeWidth={2} />
    </>
  ),
  // A card with a blank line and a question mark: which answer is real?
  bluff: (
    <>
      <rect x="8" y="10" width="40" height="30" rx="6" fill="#FFFFFF" {...S} />
      <path d="M15 22h14M15 31h8" {...S} />
      <path d="M27 31h14" stroke="#E8412C" strokeWidth={4} strokeLinecap="round" />
      <circle cx="46" cy="44" r="12" fill="#FFC93C" {...S} />
      <path d="M42 40c0-3 2-5 4-5s4 2 4 4c0 3-4 3-4 6" fill="none" {...S} />
      <circle cx="46" cy="50" r="1.5" fill={INK} />
    </>
  ),
  // A folded note with scribbles and a pencil: whose handwriting is it?
  whoWrote: (
    <>
      <path d="M10 12h30l8 8v30H10z" fill="#FFFFFF" {...S} />
      <path d="M40 12v8h8" fill="none" {...S} />
      <path d="M17 26c3-3 5 3 8 0s5 3 8 0M17 35c3-3 5 3 8 0" fill="none" {...S} strokeWidth={2.5} />
      <path d="M36 54l18-18 5 5-18 18-7 2z" fill="#FFC93C" {...S} />
      <path d="M50 40l5 5" {...S} />
    </>
  ),
  // A folded map with a pin.
  mapQuiz: (
    <>
      <path d="M8 16l14-6 20 6 14-6v38l-14 6-20-6-14 6z" fill="#FFFFFF" {...S} />
      <path d="M22 10v38M42 16v38" fill="none" {...S} />
      <path d="M32 40c-6-7-9-11-9-16a9 9 0 0 1 18 0c0 5-3 9-9 16z" fill="#E8412C" {...S} />
      <circle cx="32" cy="24" r="3.5" fill="#FFF4DE" {...S} strokeWidth={2} />
    </>
  ),
  // A hat and a mask.
  mafia: (
    <>
      <path d="M8 34h48" {...S} strokeWidth={4} />
      <path d="M16 34c0-14 4-22 16-22s16 8 16 22z" fill={INK} {...S} />
      <path d="M17 28h30" stroke="#E8412C" strokeWidth={5} />
      <path d="M14 40h36c0 8-6 14-18 14S14 48 14 40z" fill="#FFFFFF" {...S} />
      <circle cx="25" cy="45" r="3" fill={INK} />
      <circle cx="39" cy="45" r="3" fill={INK} />
    </>
  ),
  solo: (
    <>
      <circle cx="32" cy="22" r="11" fill="#FFFFFF" {...S} />
      <path d="M12 58c2-11 10-17 20-17s18 6 20 17z" fill="#FFC93C" {...S} />
    </>
  ),
  group: (
    <>
      <circle cx="20" cy="24" r="9" fill="#FFFFFF" {...S} />
      <circle cx="44" cy="24" r="9" fill="#FFFFFF" {...S} />
      <path d="M4 56c1-9 7-14 16-14s15 5 16 14z" fill="#FFC93C" {...S} />
      <path d="M28 56c1-9 7-14 16-14s15 5 16 14z" fill="#12A6A0" {...S} />
    </>
  ),
};

export function GameArt({ kind, size = 64, className }: { kind: GameArtKind; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={className}>
      {art[kind]}
    </svg>
  );
}
