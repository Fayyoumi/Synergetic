"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { formatNumber } from "@/lib/i18n/digits";

/**
 * Counts up to `value` (locale digits). Screen readers and tests get the final value at once
 * (`data-value`, plus the visible text settles on it); motion-sensitive users see it instantly.
 */
export function CountUp({ value, ms = 900, className, testId }: { value: number; ms?: number; className?: string; testId?: string }) {
  const locale = useLocale();
  // Starts from 0 only where it will animate (client, motion allowed); otherwise shows the value.
  const [shown, setShown] = useState(() =>
    typeof window !== "undefined" && value > 0 && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : value,
  );
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || value <= 0) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return (
    <span className={className} data-testid={testId} data-value={value} data-done={shown === value}>
      {formatNumber(shown, locale)}
    </span>
  );
}
