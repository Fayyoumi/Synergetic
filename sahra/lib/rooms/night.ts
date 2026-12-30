/** End-of-night summary for a room (shared by the API and the UI). */
export type NightView = {
  code: string;
  status: "lobby" | "playing" | "ended";
  gamesPlayed: number;
  players: { seatId: string; name: string; color: string; points: number }[];
  titles: { id: string; seatId: string; name: string; title: string }[];
  mySeatId: string | null;
  /** The group whose night it was, if any. */
  group: { id: string; name: string } | null;
  /** On a group's night: the viewer's own secret answers, which they may keep in the group's memories. */
  mySecrets: { id: string; prompt: string; answer: string; saved: boolean }[];
  /** The viewer's own rating of the night, if they gave one. */
  myFeedback: { rating: "great" | "ok" | "meh"; comment: string | null } | null;
};

export type NightResponse = { ok: true; night: NightView } | { ok: false; error: string };
