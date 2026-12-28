"use client";

import { useState } from "react";

const COLOURS = ["#E8412C", "#FFC93C", "#12A6A0", "#2E8B57", "#FFF4DE"];

type Piece = { left: number; size: number; colour: string; round: boolean; dx: number; spin: number; dur: number; delay: number };

function makePieces(count: number): Piece[] {
  return Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100,
    size: 7 + Math.random() * 7,
    colour: COLOURS[i % COLOURS.length],
    round: i % 3 === 0,
    dx: (Math.random() - 0.5) * 160,
    spin: 360 + Math.random() * 540,
    dur: 1.6 + Math.random() * 1.4,
    delay: Math.random() * 0.35,
  }));
}

/**
 * A one-shot burst of flat confetti (ink-outlined squares and dots in the brand colours)
 * over the whole screen. Remount it (change `key`) to fire again. Hidden with reduced motion.
 */
export function Confetti({ count = 36 }: { count?: number }) {
  const [pieces] = useState(() => makePieces(count));
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden" data-testid="confetti">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti-piece border-2 border-ink"
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.round ? p.size : p.size * 0.6,
              background: p.colour,
              borderRadius: p.round ? "999px" : "2px",
              "--dx": `${p.dx}px`,
              "--spin": `${p.spin}deg`,
              "--dur": `${p.dur}s`,
              "--delay": `${p.delay}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
