import { normalizeTeamKey } from "@shared/helpers";
import type { Game, LadderGameCp, LadderMatch } from "@shared/types";

import {
  formatSignedCp,
  getUserGameCp,
  getUserLadderMatchCp,
} from "./ladderMatchCp";

const cp = (finalXp: number, streakCount: number): LadderGameCp => ({
  streakCount,
  baseXp: finalXp,
  streakMultiplier: 0,
  streakBonus: 0,
  rankMultiplier: 0,
  rankXp: 0,
  demonBonus: 0,
  distanceMultiplier: 0,
  distanceBonus: 0,
  finalXp,
});

const singlesGame = (breakdown?: Record<string, LadderGameCp>): Game =>
  ({
    gameId: "g",
    team1: { player1: { userId: "user" }, player2: null },
    team2: { player1: { userId: "opponent" }, player2: null },
    cpBreakdown: breakdown,
  }) as unknown as Game;

const match = (games: Game[], bounty: Record<string, number> = {}) =>
  ({
    games,
    matchBonuses: {
      distanceMiles: null,
      distanceMultiplier: 0,
      bountyXp: bounty,
    },
  }) as unknown as LadderMatch;

describe("ladder match CP", () => {
  it("reads the user's own side of a singles game", () => {
    const game = singlesGame({ user: cp(20, 1), opponent: cp(-15, -1) });
    expect(getUserGameCp(game, "user")?.finalXp).toBe(20);
    expect(getUserGameCp(game, "opponent")?.finalXp).toBe(-15);
    expect(getUserGameCp(game, "spectator")).toBeNull();
    expect(getUserGameCp(singlesGame(), "user")).toBeNull();
  });

  it("reads a doubles game by the user's team key", () => {
    const key = normalizeTeamKey(["user", "partner"]);
    const game = {
      team1: {
        player1: { userId: "user" },
        player2: { userId: "partner" },
      },
      team2: { player1: { userId: "a" }, player2: { userId: "b" } },
      cpBreakdown: { [key]: cp(40, 2) },
    } as unknown as Game;
    expect(getUserGameCp(game, "partner")?.finalXp).toBe(40);
  });

  it("adds the bounty to the games only when the user won the match", () => {
    const games = [
      singlesGame({ user: cp(20, 1), opponent: cp(-15, -1) }),
      singlesGame({ user: cp(40, 2), opponent: cp(-22.5, -2) }),
    ];
    const played = match(games, { user: 50, opponent: 0 });
    expect(getUserLadderMatchCp(played, "user", true)).toBe(110);
    expect(getUserLadderMatchCp(played, "user", false)).toBe(60);
    expect(getUserLadderMatchCp(played, "opponent", false)).toBe(-37.5);
  });

  it("has no total for a match scored before breakdowns were saved", () => {
    expect(
      getUserLadderMatchCp(match([singlesGame()]), "user", true),
    ).toBeNull();
  });

  it("formats signed CP", () => {
    expect(formatSignedCp(230)).toBe("+230");
    expect(formatSignedCp(-22.5)).toBe("−22.5");
  });
});
