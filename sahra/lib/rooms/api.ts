import { z } from "zod";
import { AVATAR_COLOURS } from "@/lib/profile/api";
import type { GameView, SecretView } from "./game";

/** Room HTTP API contract, shared by client and server. */

export const MAX_PLAYERS = 12;
export const ROOM_GAMES = ["trivia_team", "charades", "who_among_us", "mafia", "know_me", "bluff", "who_wrote"] as const;
export type RoomGame = (typeof ROOM_GAMES)[number];
export const MOODS = ["family", "friends", "roast"] as const;
export type RoomMood = (typeof MOODS)[number];

export const roomCode = z.string().regex(/^[0-9]{4}$/);

export const createRoomRequest = z.object({ game: z.enum(ROOM_GAMES), locale: z.enum(["ar", "en"]).default("ar") });

export const joinRoomRequest = z.object({
  name: z.string().trim().min(1).max(24),
  avatarColor: z.enum(AVATAR_COLOURS),
  deviceId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  consent: z.boolean(),
});

export const hostActionRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mood"), mood: z.enum(MOODS), roastConfirmed: z.boolean().default(false) }),
  z.object({ action: z.literal("game"), game: z.enum(ROOM_GAMES) }),
  z.object({ action: z.literal("remove"), seatId: z.uuid() }),
  z.object({ action: z.literal("end") }),
  z.object({ action: z.literal("emotes"), enabled: z.boolean() }),
  /** Make this the night of one of the host's groups (titles go to its history), or of none. */
  z.object({ action: z.literal("group"), groupId: z.uuid().nullable() }),
  /** The phone remote: show a one-time pairing code, or unpair the phone. */
  z.object({ action: z.literal("remote_open") }),
  z.object({ action: z.literal("remote_stop") }),
]);
export type HostAction = z.input<typeof hostActionRequest>;

export type Seat = {
  id: string;
  name: string;
  color: string;
  team: 1 | 2 | null;
  joinedAt: string;
};

export type RoomView = {
  code: string;
  status: "lobby" | "playing" | "ended";
  mood: RoomMood;
  game: RoomGame | null;
  seats: Seat[];
  full: boolean;
  /** The host can switch stickers off for the room. */
  emotesEnabled: boolean;
  /** The group whose night this is, if any (not shown to visitors). */
  group: { id: string; name: string } | null;
  /** A phone is paired as the host's remote. */
  remotePaired: boolean;
  /** Present for the host and seated players only ("remote" is the host's paired phone). */
  role: "host" | "player" | "visitor" | "remote";
  mySeatId: string | null;
};

export type RoomErrorCode =
  | "unconfigured"
  | "unauthenticated"
  | "bad_request"
  | "not_found"
  | "ended"
  | "full"
  | "consent_required"
  | "removed"
  | "minor_mood"
  | "minor_seated"
  | "roast_unconfirmed"
  | "not_host"
  | "not_seated"
  | "not_member"
  | "emotes_off"
  | "emote_not_allowed"
  | "emote_too_fast"
  | "remote_invalid"
  | "server_error";

/** TV lobby on a group's night: who said they're coming and isn't seated yet (null when it isn't tonight). */
export type ExpectedView = { waiting: { name: string | null; color: string }[]; arrived: number; maybe: number } | null;

/** `remoteToken` comes back only to the host, from `remote_open`. */
export type RoomResponse = { ok: true; room: RoomView; remoteToken?: string } | { ok: false; error: RoomErrorCode };

/** Realtime topics. */
export const roomTopic = (code: string) => `room:${code}`;
export const seatTopic = (code: string, seatId: string) => `room:${code}:p:${seatId}`;

/** Broadcast events the server sends on the room topic (protocol v1). */
export const roomBroadcast = z.discriminatedUnion("type", [
  z.object({ v: z.literal(1), type: z.literal("room"), room: z.custom<Omit<RoomView, "role" | "mySeatId">>() }),
  z.object({ v: z.literal(1), type: z.literal("removed"), seatId: z.string() }),
  /** Full public game state after every change. */
  z.object({ v: z.literal(1), type: z.literal("state"), game: z.custom<GameView>((x) => typeof x === "object" && x !== null) }),
  /** Private: only ever sent on the player's own channel (room:CODE:p:SEAT). */
  z.object({ v: z.literal(1), type: z.literal("secret"), secret: z.custom<SecretView>((x) => typeof x === "object" && x !== null) }),
  /** A seat answered the current question (who, never what). */
  z.object({ v: z.literal(1), type: z.literal("answered"), seatId: z.string(), index: z.number() }),
  /** A sticker a player sent (already checked and rate-limited by the server). */
  z.object({ v: z.literal(1), type: z.literal("emote"), key: z.string(), seatId: z.string(), emote: z.string() }),
]);

/** A phone sends a sticker. */
export const emoteRequest = z.object({ emote: z.string().min(1).max(32) });
export type EmoteResponse = { ok: true } | { ok: false; error: RoomErrorCode };
export type RoomBroadcast = z.infer<typeof roomBroadcast>;

/** What each client publishes as its presence. */
export const presencePayload = z.object({
  v: z.literal(1),
  role: z.enum(["host", "player"]),
  seatId: z.string().nullable(),
  /** "active" = app in the foreground; "away" = switched app / locked screen. */
  status: z.enum(["active", "away"]),
  since: z.number(),
});
export type PresencePayload = z.infer<typeof presencePayload>;
