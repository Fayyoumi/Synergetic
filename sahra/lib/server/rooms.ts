import "server-only";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import blocklist from "@/content/blocklist.json";
import { createTextFilter } from "@/lib/content/textFilter";
import { isMinor } from "@/lib/profile/api";
import {
  MAX_PLAYERS,
  roomTopic,
  type HostAction,
  type RoomBroadcast,
  type RoomErrorCode,
  type RoomGame,
  type RoomMood,
  type RoomView,
  type Seat,
} from "@/lib/rooms/api";
import { logEvent } from "./events";
import { GroupService } from "./groups";
import { RoomGameService } from "./roomGame";
import { EMOTE_GAP_MS, checkEmote } from "@/lib/game/emotes";
import { ownedStickerPacks } from "@/lib/game/shop";

const filterName = createTextFilter(blocklist);
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

type RoomRow = {
  id: string;
  code: string;
  host_profile_id: string | null;
  mood: RoomMood;
  status: "lobby" | "playing" | "ended";
  game: RoomGame | null;
  expires_at: string;
  emotes_enabled: boolean;
  group_id: string | null;
  remote_profile_id: string | null;
};

type SeatRow = {
  id: string;
  profile_id: string | null;
  guest_device_id: string | null;
  display_name: string;
  avatar_color: string;
  team: 1 | 2 | null;
  joined_at: string;
};

export type RoomOutcome = { ok: true; room: RoomView; remoteToken?: string } | { ok: false; error: RoomErrorCode };

const fail = (error: RoomErrorCode): RoomOutcome => ({ ok: false, error });

export class RoomService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
  ) {}

  // ------------------------------------------------------------- create

  async create(game: RoomGame, locale: "ar" | "en" = "ar"): Promise<RoomOutcome> {
    // Free the codes of rooms that expired.
    await this.db.from("rooms").update({ status: "ended" }).neq("status", "ended").lt("expires_at", new Date().toISOString());
    for (let attempt = 0; attempt < 30; attempt++) {
      const code = String(randomInt(0, 10_000)).padStart(4, "0");
      const { data, error } = await this.db
        .from("rooms")
        .insert({ code, host_profile_id: this.userId, game, locale, game_state: { v: 1, phase: "lobby" } })
        .select("id, code, host_profile_id, mood, status, game, expires_at, emotes_enabled, group_id, remote_profile_id")
        .single<RoomRow>();
      if (!error && data) {
        void logEvent("room_created", { game }, { profileId: this.userId, roomId: data.id });
        return this.view(data);
      }
      if (error?.code !== "23505") throw error; // anything but "code taken"
    }
    return fail("server_error");
  }

  // ------------------------------------------------------------- read

  async get(code: string): Promise<RoomOutcome> {
    const room = await this.load(code);
    if (!room) return fail("not_found");
    if (room.status === "ended") return fail("ended");
    return this.view(room);
  }

  // ------------------------------------------------------------- join

  async join(
    code: string,
    input: { name: string; avatarColor: string; deviceId: string; consent: boolean },
  ): Promise<RoomOutcome> {
    const room = await this.load(code);
    if (!room) return fail("not_found");
    if (room.status === "ended") return fail("ended");

    const seats = await this.seats(room.id);
    // Reconnect: the same account, or the same device with the same name, gets its seat back.
    const mine =
      seats.find((s) => s.profile_id === this.userId) ??
      seats.find(
        (s) => s.guest_device_id === input.deviceId && s.display_name.trim().toLowerCase() === input.name.trim().toLowerCase(),
      );
    if (mine) {
      if (mine.profile_id !== this.userId) {
        await this.db.from("room_players").update({ profile_id: this.userId }).eq("id", mine.id);
      }
      await this.touch(room.id);
      return this.view(room);
    }

    // A player the host removed can't come straight back in.
    const { count: removed } = await this.db
      .from("room_players")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id)
      .eq("profile_id", this.userId)
      .not("removed_at", "is", null);
    if ((removed ?? 0) > 0) return fail("removed");

    if (!input.consent) return fail("consent_required");
    if (seats.length >= MAX_PLAYERS) return fail("full");

    // Under-18 players only join Family-mood nights.
    const { data: profile } = await this.db.from("profiles").select("birth_year").eq("id", this.userId).maybeSingle();
    if (room.mood !== "family" && isMinor((profile?.birth_year as number | null) ?? null)) return fail("minor_mood");

    const filtered = filterName(input.name);
    const { error } = await this.db.from("room_players").insert({
      room_id: room.id,
      profile_id: this.userId,
      guest_device_id: input.deviceId,
      display_name: filtered.text,
      name_flagged: filtered.flagged,
      avatar_color: input.avatarColor,
      consent_at: new Date().toISOString(),
    });
    if (error) {
      // Same device joined twice at once: the unique index keeps one seat.
      if (error.code === "23505") return this.get(code);
      throw error;
    }
    await this.touch(room.id);
    void logEvent("player_joined", { players: seats.length + 1 }, { profileId: this.userId, deviceId: input.deviceId, roomId: room.id });
    return this.broadcastAndView(room);
  }

  // ------------------------------------------------------------- host actions

  async hostAction(code: string, action: HostAction): Promise<RoomOutcome> {
    const room = await this.load(code);
    if (!room) return fail("not_found");
    if (room.host_profile_id !== this.userId) return fail("not_host");
    if (room.status === "ended") return fail("ended");

    switch (action.action) {
      case "mood": {
        if (action.mood === "roast" && !action.roastConfirmed) return fail("roast_unconfirmed");
        if (action.mood !== "family" && (await this.hasMinor(room.id))) return fail("minor_seated");
        await this.db
          .from("rooms")
          .update({
            mood: action.mood,
            roast_confirmed_at: action.mood === "roast" ? new Date().toISOString() : null,
          })
          .eq("id", room.id);
        break;
      }
      case "game":
        await this.db.from("rooms").update({ game: action.game }).eq("id", room.id);
        break;
      case "remove":
        await this.db
          .from("room_players")
          .update({ removed_at: new Date().toISOString() })
          .eq("id", action.seatId)
          .eq("room_id", room.id);
        await this.send(room.code, { v: 1, type: "removed", seatId: action.seatId });
        await new RoomGameService(this.db, this.userId).removeFromGame(room.id, action.seatId);
        break;
      case "emotes":
        await this.db.from("rooms").update({ emotes_enabled: action.enabled }).eq("id", room.id);
        break;
      case "group":
        if (action.groupId && !(await new GroupService(this.db, this.userId).isMember(action.groupId))) return fail("not_member");
        await this.db.from("rooms").update({ group_id: action.groupId }).eq("id", room.id);
        break;
      case "remote_open": {
        // A fresh one-time code each time; the paired phone (if any) keeps working until another pairs.
        const token = randomBytes(16).toString("hex");
        await this.db.from("rooms").update({ remote_token: token }).eq("id", room.id);
        await this.touch(room.id);
        const view = await this.view(room);
        return view.ok ? { ...view, remoteToken: token } : view;
      }
      case "remote_stop":
        await this.db.from("rooms").update({ remote_token: null, remote_profile_id: null }).eq("id", room.id);
        break;
      case "end": {
        await this.db.from("rooms").update({ status: "ended" }).eq("id", room.id);
        const seats = await this.seats(room.id);
        const [{ data: created }, { count: games }] = await Promise.all([
          this.db.from("rooms").select("created_at").eq("id", room.id).single<{ created_at: string }>(),
          this.db.from("games").select("id", { count: "exact", head: true }).eq("room_id", room.id),
        ]);
        void logEvent(
          "room_ended",
          {
            players: seats.length,
            total_duration_sec: created ? Math.round((Date.now() - Date.parse(created.created_at)) / 1000) : null,
            games_played: games ?? 0,
          },
          { profileId: this.userId, roomId: room.id },
        );
        break;
      }
    }
    await this.touch(room.id);
    const fresh = (await this.load(code))!;
    return this.broadcastAndView(fresh);
  }

  // ------------------------------------------------------------- phone remote

  /** A phone scans the TV's pairing code: it becomes the host's remote (the code is used up). */
  async pairRemote(code: string, token: string): Promise<RoomOutcome> {
    const room = await this.load(code);
    if (!room) return fail("not_found");
    if (room.status === "ended") return fail("ended");
    if (room.host_profile_id === this.userId) return this.view(room);
    const { data } = await this.db
      .from("rooms")
      .update({ remote_profile_id: this.userId, remote_token: null })
      .eq("id", room.id)
      .eq("remote_token", token)
      .select("id");
    if (!data?.length) return fail("remote_invalid");
    void logEvent("remote_paired", { game: room.game }, { profileId: this.userId, roomId: room.id });
    await this.touch(room.id);
    return this.broadcastAndView((await this.load(code))!);
  }

  // ------------------------------------------------------------- emotes

  /**
   * A seated player sends a sticker: checked against the room (on, mood), ownership
   * (free set for now) and the per-seat rate limit (atomic, in the database), then broadcast.
   */
  async emote(code: string, emote: string): Promise<{ ok: true } | { ok: false; error: RoomErrorCode }> {
    const room = await this.load(code);
    if (!room) return { ok: false, error: "not_found" };
    if (room.status === "ended") return { ok: false, error: "ended" };
    if (!room.emotes_enabled) return { ok: false, error: "emotes_off" };
    const { data: seat } = await this.db
      .from("room_players")
      .select("id")
      .eq("room_id", room.id)
      .eq("profile_id", this.userId)
      .is("removed_at", null)
      .maybeSingle<{ id: string }>();
    if (!seat) return { ok: false, error: "not_seated" };
    const { data: owned } = await this.db.from("owned_items").select("item_id").eq("profile_id", this.userId);
    const packs = ownedStickerPacks((owned ?? []).map((o: { item_id: string }) => o.item_id));
    if (checkEmote(emote, room.mood, packs) !== "ok") return { ok: false, error: "emote_not_allowed" };
    const { data: claimed, error } = await this.db.rpc("emote_claim", { p_seat: seat.id, p_gap_ms: EMOTE_GAP_MS });
    if (error) throw error;
    if (!claimed) return { ok: false, error: "emote_too_fast" };
    await this.send(room.code, { v: 1, type: "emote", key: randomUUID(), seatId: seat.id, emote });
    void logEvent("emote_sent", { emote, game: room.game }, { profileId: this.userId, roomId: room.id });
    return { ok: true };
  }

  // ------------------------------------------------------------- helpers

  private async load(code: string): Promise<RoomRow | null> {
    const { data } = await this.db
      .from("rooms")
      .select("id, code, host_profile_id, mood, status, game, expires_at, emotes_enabled, group_id, remote_profile_id")
      .eq("code", code)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<RoomRow>();
    if (data && data.status !== "ended" && Date.parse(data.expires_at) < Date.now()) {
      await this.db.from("rooms").update({ status: "ended" }).eq("id", data.id);
      return { ...data, status: "ended" };
    }
    return data;
  }

  private async seats(roomId: string): Promise<SeatRow[]> {
    const { data, error } = await this.db
      .from("room_players")
      .select("id, profile_id, guest_device_id, display_name, avatar_color, team, joined_at")
      .eq("room_id", roomId)
      .is("removed_at", null)
      .order("joined_at");
    if (error) throw error;
    return (data ?? []) as SeatRow[];
  }

  private async hasMinor(roomId: string): Promise<boolean> {
    const seats = await this.seats(roomId);
    const ids = seats.map((s) => s.profile_id).filter((x): x is string => !!x);
    if (!ids.length) return false;
    const { data } = await this.db.from("profiles").select("birth_year").in("id", ids);
    return (data ?? []).some((p) => isMinor(p.birth_year as number | null) === true);
  }

  private async group(room: RoomRow): Promise<RoomView["group"]> {
    if (!room.group_id) return null;
    const { data } = await this.db.from("groups").select("id, name").eq("id", room.group_id).maybeSingle<{ id: string; name: string }>();
    return data;
  }

  /** Any activity pushes the 6-hour expiry back. */
  private async touch(roomId: string) {
    const now = Date.now();
    await this.db
      .from("rooms")
      .update({ last_active_at: new Date(now).toISOString(), expires_at: new Date(now + ROOM_TTL_MS).toISOString() })
      .eq("id", roomId);
  }

  private async view(room: RoomRow): Promise<RoomOutcome> {
    const seats = await this.seats(room.id);
    const mySeat = seats.find((s) => s.profile_id === this.userId) ?? null;
    const role =
      room.host_profile_id === this.userId ? "host" : mySeat ? "player" : room.remote_profile_id === this.userId ? "remote" : "visitor";
    return {
      ok: true,
      room: {
        code: room.code,
        status: room.status,
        mood: room.mood,
        game: room.game,
        // Visitors (not yet joined) only learn how many are seated, not who.
        seats: role === "visitor" ? [] : seats.map(toSeat),
        full: seats.length >= MAX_PLAYERS,
        emotesEnabled: room.emotes_enabled,
        remotePaired: !!room.remote_profile_id,
        group: role === "visitor" ? null : await this.group(room),
        role,
        mySeatId: mySeat?.id ?? null,
      },
    };
  }

  private async broadcastAndView(room: RoomRow): Promise<RoomOutcome> {
    const seats = await this.seats(room.id);
    await this.send(room.code, {
      v: 1,
      type: "room",
      room: {
        code: room.code,
        status: room.status,
        mood: room.mood,
        game: room.game,
        seats: seats.map(toSeat),
        full: seats.length >= MAX_PLAYERS,
        emotesEnabled: room.emotes_enabled,
        remotePaired: !!room.remote_profile_id,
        group: await this.group(room),
      },
    });
    return this.view(room);
  }

  /** Server-side broadcast on the room's private channel (REST, no socket). */
  private async send(code: string, message: RoomBroadcast) {
    const channel = this.db.channel(roomTopic(code), { config: { private: true } });
    try {
      await channel.httpSend(message.type, message);
    } catch (e) {
      console.error("room broadcast failed", e);
    } finally {
      await this.db.removeChannel(channel);
    }
  }
}

function toSeat(s: SeatRow): Seat {
  return { id: s.id, name: s.display_name, color: s.avatar_color, team: s.team, joinedAt: s.joined_at };
}
