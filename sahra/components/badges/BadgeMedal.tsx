import type { BadgeGroup } from "@/lib/game/badgeCatalog";

const FILL: Record<BadgeGroup, string> = { start: "#12A6A0", solo: "#FFC93C", group: "#E8412C" };

/** A flat medal (ribbon + disc + star). Locked medals are outlines only. Decorative: callers label it. */
export function BadgeMedal({ group, locked = false, size = 48 }: { group: BadgeGroup; locked?: boolean; size?: number }) {
  const ink = locked ? "#6B5147" : "#2B1B17";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path d="M15 4h8l3 14h-8zM33 4h-8l-3 14h8z" fill={locked ? "none" : "#2B1B17"} stroke={ink} strokeWidth="2" strokeLinejoin="round" strokeDasharray={locked ? "3 3" : undefined} />
      <circle cx="24" cy="30" r="14" fill={locked ? "#FFF4DE" : FILL[group]} stroke={ink} strokeWidth="2.5" strokeDasharray={locked ? "4 3" : undefined} />
      <path d="M24 22l2.4 5 5.4.6-4 3.7 1.1 5.3L24 34l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z" fill={locked ? "none" : "#FFF4DE"} stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
