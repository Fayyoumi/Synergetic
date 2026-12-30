/**
 * "Who's coming?" for a group's next gathering (pure). An answer counts only for the
 * gathering time it was given for: when the time changes, everyone answers again.
 */
export const RSVPS = ["going", "maybe", "no"] as const;
export type Rsvp = (typeof RSVPS)[number];

export type RsvpRow = { profileId: string; answer: Rsvp; gatheringAt: string };
export type RsvpTally = Record<Rsvp, number> & { waiting: number };

const sameTime = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** Each member's answer for this gathering (or null). Members who left don't count. */
export function currentAnswers(rows: RsvpRow[], gatheringAt: string | null, memberIds: string[]): Map<string, Rsvp | null> {
  const out = new Map<string, Rsvp | null>(memberIds.map((id) => [id, null]));
  if (!gatheringAt) return out;
  for (const r of rows) if (out.has(r.profileId) && sameTime(r.gatheringAt, gatheringAt)) out.set(r.profileId, r.answer);
  return out;
}

export function tallyRsvp(answers: Map<string, Rsvp | null>): RsvpTally {
  const t: RsvpTally = { going: 0, maybe: 0, no: 0, waiting: 0 };
  for (const a of answers.values()) {
    if (a) t[a] += 1;
    else t.waiting += 1;
  }
  return t;
}

/** Answering is open until the gathering starts. */
export function canRsvp(gatheringAt: string | null, now: Date): boolean {
  return !!gatheringAt && Date.parse(gatheringAt) > now.getTime();
}

/**
 * On a group's night (TV lobby): is the group's gathering close enough to count as tonight?
 * From 12 hours before it starts until 6 hours after.
 */
export function gatheringIsTonight(gatheringAt: string | null, now: Date): boolean {
  if (!gatheringAt) return false;
  const d = Date.parse(gatheringAt) - now.getTime();
  return d <= 12 * 3_600_000 && d >= -6 * 3_600_000;
}

/** Who said they're coming but isn't seated yet, and how many maybes are still out. */
export function stillExpected(answers: Map<string, Rsvp | null>, seated: Set<string>): { waiting: string[]; arrived: number; maybe: number } {
  const out = { waiting: [] as string[], arrived: 0, maybe: 0 };
  for (const [id, a] of answers) {
    if (a === "going") {
      if (seated.has(id)) out.arrived += 1;
      else out.waiting.push(id);
    } else if (a === "maybe" && !seated.has(id)) out.maybe += 1;
  }
  return out;
}
