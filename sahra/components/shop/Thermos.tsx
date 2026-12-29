/** The streak freeze, drawn as a flat tea thermos ("ترمس"). Decorative: callers label it. */
export function Thermos({ size = 64, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect x="22" y="4" width="20" height="8" rx="3" fill="#FFF4DE" stroke="#2B1B17" strokeWidth="2.5" />
      <rect x="18" y="11" width="28" height="6" rx="2" fill="#2B1B17" />
      <rect x="16" y="16" width="32" height="42" rx="8" fill="#E8412C" stroke="#2B1B17" strokeWidth="2.5" />
      <rect x="22" y="26" width="20" height="18" rx="4" fill="#FFF4DE" stroke="#2B1B17" strokeWidth="2" />
      <path d="M28 40 v-8 M32 40 v-10 M36 40 v-8" stroke="#12A6A0" strokeWidth="3" strokeLinecap="round" />
      <path d="M46 26 h4 a4 4 0 0 1 4 4 v8 a4 4 0 0 1 -4 4 h-4" fill="none" stroke="#2B1B17" strokeWidth="3" />
    </svg>
  );
}
