const BULBS = ["#E8412C", "#FFC93C", "#12A6A0", "#2E8B57"];

/**
 * The player's round avatar (their colour and first letter), with the frame they bought.
 * Frames are cosmetic only. `frame` is a shop item id or null.
 */
export function FramedAvatar({ color, letter, frame, size = 56 }: { color: string; letter: string; frame: string | null; size?: number }) {
  const ring =
    frame === "frame_gold"
      ? "border-[5px] border-sunflower outline-2 outline-ink"
      : frame === "frame_chair"
        ? "border-[5px] border-chair outline-2 outline-ink"
        : "border-[3px] border-cream";
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} data-testid="framed-avatar" data-frame={frame ?? "none"} aria-hidden="true">
      <span
        className={`display-text flex h-full w-full items-center justify-center rounded-full text-ink ${ring}`}
        style={{ background: color, fontSize: size * 0.42 }}
      >
        <span className={color === "#2B1B17" ? "text-cream" : ""}>{letter}</span>
      </span>
      {frame === "frame_lights" && (
        <svg viewBox="0 0 56 56" className="pointer-events-none absolute -inset-[6px]" style={{ width: size + 12, height: size + 12 }}>
          <circle cx="28" cy="28" r="26" fill="none" stroke="#2B1B17" strokeWidth="1.5" />
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return <circle key={i} cx={28 + 26 * Math.cos(a)} cy={28 + 26 * Math.sin(a)} r="3.4" fill={BULBS[i % 4]} stroke="#2B1B17" strokeWidth="1.2" />;
          })}
        </svg>
      )}
    </span>
  );
}
