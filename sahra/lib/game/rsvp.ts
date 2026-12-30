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
