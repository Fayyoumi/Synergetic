import { z } from "zod";
import type { BoardEntry } from "@/lib/game/groupBoard";
import { RSVPS, type Rsvp, type RsvpTally } from "@/lib/game/rsvp";

export type GroupSummary = {
  id: string;
  name: string;
  isOwner: boolean;
  members: number;
  nextGatheringAt: string | null;
  /** "Who's coming?" for the next gathering: how many said yes, and my own answer. */
  rsvpGoing: number;
  myRsvp: Rsvp | null;
  rsvpOpen: boolean;
};

export type GroupMember = { id: string; name: string | null; color: string; isOwner: boolean; isMe: boolean; rsvp: Rsvp | null };
export type GroupTitle = { title: string; name: string; at: string };
/** A secret answer its author chose to keep in the group's memories. */
export type GroupMemory = { prompt: string; answer: string; name: string; at: string };

export type GroupDetail = GroupSummary & {
  inviteToken: string;
  membersList: GroupMember[];
  titles: GroupTitle[];
  memories: GroupMemory[];
  nights: number;
  /** "Who's coming?" for the next gathering (answers for an older time don't count). */
  rsvp: RsvpTally & { mine: Rsvp | null; open: boolean };
  /** Members ranked by points from the group's nights (ids match `membersList`). */
  board: BoardEntry[];
};

export type GroupInvite = { name: string; members: number; isMember: boolean; full: boolean; groupId: string };

export const groupAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().min(1).max(80) }),
  z.object({ action: z.literal("rename"), id: z.uuid(), name: z.string().min(1).max(80) }),
  z.object({ action: z.literal("schedule"), id: z.uuid(), at: z.iso.datetime({ offset: true }).nullable() }),
  z.object({ action: z.literal("remove_member"), id: z.uuid(), profileId: z.uuid() }),
  z.object({ action: z.literal("leave"), id: z.uuid() }),
  z.object({ action: z.literal("rsvp"), id: z.uuid(), answer: z.enum(RSVPS) }),
  z.object({ action: z.literal("delete"), id: z.uuid() }),
  z.object({ action: z.literal("join"), token: z.string().regex(/^[0-9a-f]{32}$/) }),
  z.object({ action: z.literal("join_room"), code: z.string().regex(/^[0-9]{4}$/) }),
]);
export type GroupAction = z.input<typeof groupAction>;

export type GroupErrorCode =
  | "unconfigured"
  | "unauthenticated"
  | "bad_request"
  | "not_found"
  | "not_owner"
  | "bad_name"
  | "name_not_allowed"
  | "too_many"
  | "full"
  | "past"
  | "too_far"
  | "no_gathering"
  | "server_error";

export type GroupsResponse = { ok: true; groups: GroupSummary[] } | { ok: false; error: GroupErrorCode };
export type GroupResponse = { ok: true; group: GroupDetail } | { ok: false; error: GroupErrorCode };
export type GroupActionResponse =
  | { ok: true; groupId: string | null; groups: GroupSummary[] }
  | { ok: false; error: GroupErrorCode };
export type GroupInviteResponse = { ok: true; invite: GroupInvite } | { ok: false; error: GroupErrorCode };
