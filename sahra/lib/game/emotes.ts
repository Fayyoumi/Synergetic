/**
 * Emotes: flat stickers players send during a night; they float up on the TV and phones.
 * Pure data and rules (no React or Next imports). Labels live in messages `emotes.items.*`.
 *
 * Every emote is sent through the server (`POST /api/rooms/[code]/emote`), which checks
 * the room's mood, ownership (the free set, plus shop packs the player owns), the host's
 * on/off switch and a per-player rate limit, then broadcasts it.
 */

export type Mood = "family" | "friends" | "roast";
const MOOD_ORDER: readonly Mood[] = ["family", "friends", "roast"];

/** Minimum time between two emotes from the same player (enforced in the database). */
export const EMOTE_GAP_MS = 2000;
/** How long a sticker stays on screen. */
export const EMOTE_SHOW_MS = 3200;
/** At most this many stickers on screen at once (older ones drop off first). */
export const MAX_ON_SCREEN = 8;

export type EmoteTone = "sunflower" | "chair" | "tomato" | "paper" | "ink" | "cream";

export type Emote = {
  id: string;
  /** A word sticker (its text comes from messages) or a Kassa face. */
  kind: "word" | "kassa";
  /** For Kassa stickers: one of Kassa's expressions. */
  face?: "laughing" | "shocked" | "sad" | "cheeky" | "neutral";
  tone: EmoteTone;
  /** The least cheeky room mood it may be used in. */
  mood: Mood;
  /** "free" for everyone; anything else is a shop item id (a sticker pack). */
  pack: string;
};

export const EMOTES: readonly Emote[] = [
  { id: "haha", kind: "word", tone: "sunflower", mood: "family", pack: "free" },
  { id: "wow", kind: "word", tone: "chair", mood: "family", pack: "free" },
  { id: "bravo", kind: "word", tone: "paper", mood: "family", pack: "free" },
  { id: "nooo", kind: "word", tone: "tomato", mood: "family", pack: "free" },
  { id: "kassa_laugh", kind: "kassa", face: "laughing", tone: "cream", mood: "family", pack: "free" },
  { id: "kassa_shock", kind: "kassa", face: "shocked", tone: "cream", mood: "family", pack: "free" },
  // Teasing: only on Friends or Roast nights.
  { id: "easy", kind: "word", tone: "ink", mood: "friends", pack: "free" },
  { id: "focus", kind: "word", tone: "sunflower", mood: "friends", pack: "free" },
  // Shop packs (bought with tokens; see lib/game/shop.ts).
  { id: "hala", kind: "word", tone: "chair", mood: "family", pack: "stickers_jordan" },
  { id: "zalameh", kind: "word", tone: "sunflower", mood: "family", pack: "stickers_jordan" },
  { id: "aash", kind: "word", tone: "tomato", mood: "family", pack: "stickers_jordan" },
  { id: "bijannen", kind: "word", tone: "paper", mood: "family", pack: "stickers_jordan" },
  { id: "kassa_cheeky", kind: "kassa", face: "cheeky", tone: "sunflower", mood: "family", pack: "stickers_kassa" },
  { id: "kassa_sad", kind: "kassa", face: "sad", tone: "chair", mood: "family", pack: "stickers_kassa" },
];

export const EMOTE_IDS = EMOTES.map((e) => e.id);

export function emoteById(id: string): Emote | undefined {
  return EMOTES.find((e) => e.id === id);
}

export function moodAllows(roomMood: Mood, min: Mood): boolean {
  return MOOD_ORDER.indexOf(min) <= MOOD_ORDER.indexOf(roomMood);
}

export type EmoteCheck = "ok" | "unknown" | "mood" | "not_owned";

/** May this emote be sent in a room with this mood, by a player owning these packs? */
export function checkEmote(id: string, roomMood: Mood, ownedPacks: ReadonlySet<string> = new Set()): EmoteCheck {
  const e = emoteById(id);
  if (!e) return "unknown";
  if (!moodAllows(roomMood, e.mood)) return "mood";
  if (e.pack !== "free" && !ownedPacks.has(e.pack)) return "not_owned";
  return "ok";
}

/** The stickers a player can use right now (what the tray shows). */
export function availableEmotes(roomMood: Mood, ownedPacks: ReadonlySet<string> = new Set()): Emote[] {
  return EMOTES.filter((e) => checkEmote(e.id, roomMood, ownedPacks) === "ok");
}

/** A sticker on screen. */
export type Floater = { key: string; emote: string; seatId: string; at: number };

/**
 * Adds a sticker to what's on screen: drops expired ones, ignores duplicates (the same
 * broadcast can arrive twice) and keeps at most MAX_ON_SCREEN, newest last.
 */
export function pushFloater(list: readonly Floater[], next: Floater, now: number): Floater[] {
  const live = list.filter((f) => now - f.at < EMOTE_SHOW_MS && f.key !== next.key);
  return [...live, next].slice(-MAX_ON_SCREEN);
}

/** Drops stickers whose time is up. */
export function expireFloaters(list: readonly Floater[], now: number): Floater[] {
  const live = list.filter((f) => now - f.at < EMOTE_SHOW_MS);
  return live.length === list.length ? (list as Floater[]) : live;
}
