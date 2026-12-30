import { describe, expect, it } from "vitest";
import { groupBoard } from "@/lib/game/groupBoard";

describe("group leaderboard", () => {
  it("ranks members by points from the group's nights, then titles", () => {
    const board = groupBoard(
      ["a", "b", "c", "d"],
      [
        { profileId: "a", gameId: "g1", points: 300 },
        { profileId: "a", gameId: "g2", points: 200 },
        { profileId: "b", gameId: "g1", points: 500 },
        { profileId: "c", gameId: "g1", points: 100 },
        { profileId: "gone", gameId: "g1", points: 9999 },
      ],
      ["b", "b", "c", "gone"],
    );
    expect(board.map((e) => [e.profileId, e.points, e.games, e.titles, e.rank])).toEqual([
      ["b", 500, 1, 2, 1],
      ["a", 500, 2, 0, 2],
      ["c", 100, 1, 1, 3],
      ["d", 0, 0, 0, null],
    ]);
  });

  it("shares a rank on a full tie, and never counts negative points", () => {
    const board = groupBoard(
      ["a", "b", "c"],
      [
        { profileId: "a", gameId: "g1", points: 100 },
        { profileId: "b", gameId: "g1", points: 100 },
        { profileId: "c", gameId: "g1", points: -50 },
      ],
      [],
    );
    expect(board.map((e) => e.rank)).toEqual([1, 1, 3]);
    expect(board[2].points).toBe(0);
    // A title on a group night counts as having played, even before a game finishes.
    expect(groupBoard(["a", "b"], [], ["b"]).map((e) => [e.profileId, e.rank])).toEqual([["b", 1], ["a", null]]);
  });
});
