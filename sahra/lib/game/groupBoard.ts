/**
 * The group's leaderboard (pure): current members ranked by the points they scored in
 * games on the group's nights. Ties share a rank. Members with no games and no titles
 * yet come last, unranked. Titles won on the group's nights are counted too (they never add points).
 */
export type BoardScore = { profileId: string; gameId: string; points: number };
export type BoardEntry = { profileId: string; points: number; games: number; titles: number; rank: number | null };

export function groupBoard(memberIds: string[], scores: BoardScore[], titleOwners: string[]): BoardEntry[] {
  const by = new Map(memberIds.map((id) => [id, { profileId: id, points: 0, games: new Set<string>(), titles: 0 }]));
  for (const s of scores) {
    const e = by.get(s.profileId);
    if (!e) continue;
    e.points += Math.max(0, s.points);
    e.games.add(s.gameId);
  }
  for (const id of titleOwners) {
    const e = by.get(id);
    if (e) e.titles += 1;
  }
  const order = new Map(memberIds.map((id, i) => [id, i]));
  const rows = [...by.values()]
    .map((e) => ({ profileId: e.profileId, points: e.points, games: e.games.size, titles: e.titles }))
    .sort((a, b) => b.points - a.points || b.titles - a.titles || b.games - a.games || order.get(a.profileId)! - order.get(b.profileId)!);
  let rank = 0;
  let prev: (typeof rows)[number] | null = null;
  return rows.map((r, i) => {
    if (!r.games && !r.titles) return { ...r, rank: null };
    if (!prev || prev.points !== r.points || prev.titles !== r.titles) rank = i + 1;
    prev = r;
    return { ...r, rank };
  });
}
