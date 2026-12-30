import { describe, expect, it } from "vitest";
import { remoteActions } from "@/lib/game/remote";

describe("phone remote", () => {
  it("offers the same game-flow moves as the TV's host screen", () => {
    expect(remoteActions("trivia_team", "lobby")).toEqual(["start"]);
    expect(remoteActions("trivia_team", "question")).toEqual([]);
    expect(remoteActions("trivia_team", "reveal")).toEqual(["advance"]);
    expect(remoteActions("trivia_team", "scoreboard")).toEqual(["advance"]);
    expect(remoteActions("trivia_team", "final")).toEqual(["lobby"]);
    expect(remoteActions("charades", "turn_ready")).toEqual(["begin"]);
    expect(remoteActions("charades", "turn_active")).toEqual([]);
    expect(remoteActions("charades", "turn_summary")).toEqual(["advance"]);
    expect(remoteActions("who_among_us", "prompts_collect")).toEqual(["advance"]);
    expect(remoteActions("who_among_us", "vote_open")).toEqual([]);
    expect(remoteActions("mafia", "night")).toEqual([]);
    expect(remoteActions("mafia", "morning")).toEqual(["advance"]);
    for (const k of ["know_me", "bluff", "who_wrote"]) expect(remoteActions(k, "reveal")).toEqual(["advance"]);
    expect(remoteActions("bluff", "write_open")).toEqual([]);
  });
});
