/**
 * The host's phone remote (جوال التحكم): which game-flow buttons it shows for a game and phase,
 * the same moves the TV's host screen offers. Mood, removing players and ending the night stay on the TV.
 */
export type RemoteAction = "start" | "advance" | "begin" | "lobby";

const ADVANCE: Record<string, readonly string[]> = {
  trivia_team: ["reveal", "scoreboard"],
  charades: ["turn_summary"],
  who_among_us: ["prompts_collect", "reveal"],
  know_me: ["reveal"],
  bluff: ["reveal"],
  who_wrote: ["reveal"],
  mafia: ["roles", "morning", "verdict"],
};

export function remoteActions(kind: string, phase: string): RemoteAction[] {
  if (phase === "lobby") return ["start"];
  if (phase === "final") return ["lobby"];
  if (kind === "charades" && phase === "turn_ready") return ["begin"];
  return ADVANCE[kind]?.includes(phase) ? ["advance"] : [];
}

/** Pairing tokens: 32 lowercase hex characters, used once. */
export const REMOTE_TOKEN = /^[0-9a-f]{32}$/;
