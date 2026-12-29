/** A flat trophy cup with an eight-point star. Decorative. */
export function CupIcon({ size = 64, className = "" }: { size?: number; className?: string }) {
  const S = { stroke: "#2B1B17", strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      <path d="M14 12h8M42 12h8M14 12c0 10 4 16 10 17M50 12c0 10-4 16-10 17" fill="none" {...S} />
      <path d="M20 8h24v14c0 9-5 15-12 15S20 31 20 22z" fill="#FFC93C" {...S} />
      <path d="M32 14l2 4 4-2-2 4 4 2-4 2 2 4-4-2-2 4-2-4-4 2 2-4-4-2 4-2-2-4 4 2z" fill="#FFF4DE" {...S} strokeWidth={1.5} />
      <path d="M28 37h8v8h-8z" fill="#FFC93C" {...S} />
      <path d="M20 45h24v9H20z" fill="#E8412C" {...S} />
    </svg>
  );
}
