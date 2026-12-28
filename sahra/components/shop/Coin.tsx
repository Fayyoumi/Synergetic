/** Sahra's token: a flat sunflower coin with an eight-point star (decorative). */
export function Coin({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={`shrink-0 ${className ?? ""}`}>
      <circle cx="12" cy="12" r="10.5" fill="#FFC93C" stroke="#2B1B17" strokeWidth="2" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="#2B1B17" strokeWidth="1.2" />
      <path d="M12 7.5l1.3 3.2 3.2 1.3-3.2 1.3-1.3 3.2-1.3-3.2-3.2-1.3 3.2-1.3z" fill="#2B1B17" />
    </svg>
  );
}

/** A token amount with the coin, e.g. in prices and the balance chip. */
export function TokenAmount({ value, size = 18, className }: { value: string; size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${className ?? ""}`}>
      <Coin size={size} />
      <span>{value}</span>
    </span>
  );
}
