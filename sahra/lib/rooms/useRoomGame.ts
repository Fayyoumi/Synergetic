"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { countdownFrom } from "@/lib/game/scoring";
import type { GameView } from "./game";
import { gameApi } from "./client";

/**
 * The public game state for a room: loaded once, then kept up to date from
 * "state" and "answered" broadcasts. Older states (by server time) are ignored.
 */
export function useRoomGame(code: string) {
  const [game, setGameState] = useState<GameView | null>(null);
  const [offset, setOffset] = useState(0);
  const latest = useRef(0);

  const setGame = useCallback((g: GameView) => {
    if (g.serverNow < latest.current) return;
    latest.current = g.serverNow;
    setOffset(g.serverNow - Date.now());
    setGameState(g);
  }, []);

  const refresh = useCallback(async () => {
    const r = await gameApi.get(code);
    if (r.ok) setGame(r.game);
  }, [code, setGame]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onAnswered = useCallback((seatId: string, index: number) => {
    setGameState((g) => {
      if (g?.kind === "bluff") {
        // Two steps per round: index * 2 while writing, index * 2 + 1 while picking.
        if (g.phase === "write_open" && index === g.index * 2 && !g.written.includes(seatId)) return { ...g, written: [...g.written, seatId] };
        if (g.phase === "pick_open" && index === g.index * 2 + 1 && !g.picked.includes(seatId)) return { ...g, picked: [...g.picked, seatId] };
        return g;
      }
      if (g?.kind === "who_wrote") {
        // The index is the stage: one per timed phase.
        if (index !== g.stage) return g;
        if (g.phase === "write_open" && !g.written.includes(seatId)) return { ...g, written: [...g.written, seatId] };
        if (g.phase === "guess_open" && !g.done.includes(seatId)) return { ...g, done: [...g.done, seatId] };
        return g;
      }
      if (g?.kind === "know_me") {
        if (g.phase !== "answer_open" || g.index !== index || g.picked.includes(seatId)) return g;
        return { ...g, picked: [...g.picked, seatId] };
      }
      if (!g || g.kind !== "trivia_team" || g.phase !== "question" || g.index !== index || g.answered.includes(seatId)) return g;
      return { ...g, answered: [...g.answered, seatId] };
    });
  }, []);

  return { game, setGame, onAnswered, offset, refresh };
}

/** Countdown synced to the server clock; calls onZero once per question when it hits 0. */
export function useQuestionCountdown(
  startedAt: number | null,
  offset: number,
  active: boolean,
  onZero?: () => void,
  totalSec = 15,
) {
  const [seconds, setSeconds] = useState(totalSec);
  const fired = useRef<number | null>(null);
  const zero = useRef(onZero);
  useEffect(() => {
    zero.current = onZero;
  });
  useEffect(() => {
    if (!active || startedAt === null) return;
    const tick = () => {
      const s = countdownFrom(totalSec, Date.now() + offset - startedAt);
      setSeconds(s);
      if (s === 0 && fired.current !== startedAt) {
        fired.current = startedAt;
        zero.current?.();
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [startedAt, offset, active, totalSec]);
  return seconds;
}
