/** Groups (جماعات): pure rules, no React or server imports. */

export const GROUP_NAME_MAX = 40;
/** Members per group (a big family gathering, not a public club). */
export const MAX_MEMBERS = 30;
/** Groups one person may own, and belong to. */
export const MAX_OWNED = 10;
export const MAX_GROUPS = 20;
/** The next gathering can be set at most this far ahead. */
export const GATHERING_MAX_DAYS = 60;

/** Trims and collapses spaces; null if empty or too long. */
export function cleanGroupName(input: string): string | null {
  const name = input.replace(/\s+/g, " ").trim();
  if (!name || [...name].length > GROUP_NAME_MAX) return null;
  return name;
}

export type GatheringCheck = "ok" | "past" | "too_far";

export function checkGathering(at: Date, now: Date): GatheringCheck {
  if (Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) return "past";
  if (at.getTime() - now.getTime() > GATHERING_MAX_DAYS * 86_400_000) return "too_far";
  return "ok";
}

/** The soonest gathering still ahead (a gathering counts as ahead until 6 hours after it starts). */
export function nextGathering<T extends { nextGatheringAt: string | null }>(groups: T[], now: Date): (T & { nextGatheringAt: string }) | null {
  const ahead = groups
    .filter((g): g is T & { nextGatheringAt: string } => !!g.nextGatheringAt && Date.parse(g.nextGatheringAt) + 6 * 3_600_000 > now.getTime())
    .sort((a, b) => Date.parse(a.nextGatheringAt) - Date.parse(b.nextGatheringAt));
  return ahead[0] ?? null;
}

export type JoinCheck = "ok" | "member" | "full" | "too_many";

export function checkJoin(opts: { isMember: boolean; members: number; myGroups: number }): JoinCheck {
  if (opts.isMember) return "member";
  if (opts.members >= MAX_MEMBERS) return "full";
  if (opts.myGroups >= MAX_GROUPS) return "too_many";
  return "ok";
}

const AMMAN = "Asia/Amman";

/** Amman's wall-clock time for an instant, as "YYYY-MM-DDTHH:mm" (a datetime-local value). */
export function isoToAmmanLocal(iso: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: AMMAN,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** A datetime-local value read as Amman time (gatherings are in Jordan, whatever the phone's zone). */
export function ammanLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Guess with the offset at that moment, then correct once (handles any offset change).
  let t = wall;
  for (let i = 0; i < 2; i++) {
    const shown = isoToAmmanLocal(new Date(t).toISOString());
    const [d, h] = shown.split("T");
    const [y, mo, da] = d.split("-").map(Number);
    const [hh, mi] = h.split(":").map(Number);
    t += wall - Date.UTC(y, mo - 1, da, hh, mi);
  }
  return new Date(t).toISOString();
}
