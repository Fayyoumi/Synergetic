import { tierName, type Tier } from "@/lib/game/leagues";

/** Flat shield per tier, with 1–5 stars so the tier never depends on colour alone. */
const STYLE: Record<Tier, { fill: string; star: string }> = {
  bronze: { fill: "#6B5147", star: "#FFF4DE" },
  silver: { fill: "#FFF4DE", star: "#2B1B17" },
  gold: { fill: "#FFC93C", star: "#2B1B17" },
  diamond: { fill: "#12A6A0", star: "#FFF4DE" },
  legend: { fill: "#E8412C", star: "#FFC93C" },
};

function star(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

/** `tier` is 1..5, or null while loading (an empty shield of the same size). */
export function TierBadge({ tier, size = 56, label }: { tier: number | null; size?: number; label?: string }) {
  const s = tier ? STYLE[tierName(tier)] : { fill: "#FFF4DE", star: "transparent" };
  const n = tier ?? 0;
  // Stars: one row of up to 3, then a second row.
  const rows = n <= 3 ? [n] : [3, n - 3];
  return (
    <svg
      viewBox="0 0 48 56"
      width={size}
      height={(size * 56) / 48}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="tier-badge"
      data-tier={tier ?? "none"}
      className="shrink-0"
    >
      <path d="M24 2 L45 9 V27 C45 41 35 50 24 54 C13 50 3 41 3 27 V9 Z" fill={s.fill} stroke="#2B1B17" strokeWidth="3" strokeLinejoin="round" />
      {rows.map((count, row) =>
        Array.from({ length: count }, (_, i) => {
          const y = rows.length === 1 ? 29 : 22 + row * 14;
          const x = 24 + (i - (count - 1) / 2) * 12;
          return <polygon key={`${row}-${i}`} points={star(x, y, 6)} fill={s.star} stroke={s.star === "transparent" ? "none" : "#2B1B17"} strokeWidth="1" strokeLinejoin="round" />;
        }),
      )}
    </svg>
  );
}
