import type { Game, Ladder, LadderMatch } from "@shared/types";

import {
  findLadderStanding,
  getLadderMatchTargetGame,
  getLadderScheduleTarget,
  isLadderGameAwaitingUser,
  summariseLadderForUser,
} from "./ladderCompetitionEntry";

const player = (userId: string) => ({ userId });

const game = (overrides: Partial<Game> = {}): Game =>
  ({
    gameId: "g1",
    team1: { player1: player("user"), player2: null },
    team2: { player1: player("opponent"), player2: null },
    approvalStatus: "",
    reporter: "",
    result: null,
    ...overrides,
  }) as unknown as Game;

const match = (overrides: Partial<LadderMatch> = {}): LadderMatch =>
  ({
    ladderMatchId: "m1",
    matchDate: "10-12-2026",
    matchTime: { start: "18:00" },
    participants: ["user", "opponent"],
    matchStatus: "accepted",
    bestOf: 3,
    games: [
      game({ gameId: "g1" }),
      game({ gameId: "g2" }),
      game({ gameId: "g3" }),
    ],
    createdAt: new Date(2026, 11, 1),
    ...overrides,
  }) as unknown as LadderMatch;

const pendingFromOpponent = (gameId: string) =>
  game({
    gameId,
    approvalStatus: "pending",
    reporter: "opponent",
    result: { winner: { team: "Team 2" } } as Game["result"],
  });

describe("isLadderGameAwaitingUser", () => {
  it("is true for a pending game the opponent reported", () => {
    expect(isLadderGameAwaitingUser(pendingFromOpponent("g1"), "user")).toBe(
      true,
    );
  });

  it("is false for a game the user's own side reported", () => {
    const doublesGame = game({
      approvalStatus: "pending",
      reporter: "partner",
      team1: { player1: player("user"), player2: player("partner") },
    } as Partial<Game>);
    expect(isLadderGameAwaitingUser(doublesGame, "user")).toBe(false);
  });

  it("is false for a game the user is not in", () => {
    expect(isLadderGameAwaitingUser(pendingFromOpponent("g1"), "other")).toBe(
      false,
    );
  });
});

describe("getLadderScheduleTarget", () => {
  it("prefers a match with a game awaiting the user's approval", () => {
    const matches = [
      match({ ladderMatchId: "sooner", matchDate: "09-12-2026" }),
      match({
        ladderMatchId: "awaiting",
        matchDate: "12-12-2026",
        games: [pendingFromOpponent("g1"), game({ gameId: "g2" })],
      }),
    ];
    expect(getLadderScheduleTarget(matches, "user")).toEqual({
      id: "awaiting",
      awaitingApproval: true,
    });
  });

  it("falls back to the earliest accepted match", () => {
    const matches = [
      match({ ladderMatchId: "later", matchDate: "14-12-2026" }),
      match({ ladderMatchId: "done", matchStatus: "completed" }),
      match({ ladderMatchId: "next", matchDate: "11-12-2026" }),
    ];
    expect(getLadderScheduleTarget(matches, "user")).toEqual({
      id: "next",
      awaitingApproval: false,
      matchDate: "11-12-2026",
    });
  });

  it("returns null with nothing left to play", () => {
    expect(
      getLadderScheduleTarget([match({ matchStatus: "completed" })], "user"),
    ).toBeNull();
  });
});

describe("getLadderMatchTargetGame", () => {
  it("targets the game awaiting approval", () => {
    const target = getLadderMatchTargetGame(
      match({ games: [game({ gameId: "g1" }), pendingFromOpponent("g2")] }),
      "user",
    );
    expect(target).toEqual({ id: "g2", awaitingApproval: true });
  });

  it("targets the next reportable game otherwise", () => {
    expect(getLadderMatchTargetGame(match(), "user")).toEqual({
      id: "g1",
      awaitingApproval: false,
    });
  });

  it("targets nothing on a completed match", () => {
    expect(
      getLadderMatchTargetGame(match({ matchStatus: "completed" }), "user"),
    ).toBeNull();
  });
});

describe("findLadderStanding", () => {
  it("ranks a singles participant by the ladder order", () => {
    const standing = findLadderStanding(
      {
        participants: [
          { userId: "a", numberOfWins: 3, competitionXP: 30 },
          { userId: "user", numberOfWins: 2, competitionXP: 20 },
        ] as never,
      },
      "user",
    );
    expect(standing).toEqual({ wins: 2, rank: 2 });
  });

  it("finds the user's doubles team", () => {
    const standing = findLadderStanding(
      {
        teams: [
          {
            teamKey: "t1",
            playerIds: ["user", "partner"],
            numberOfWins: 1,
            XP: 10,
          },
        ] as never,
      },
      "user",
    );
    expect(standing).toEqual({ wins: 1, rank: 1 });
  });

  it("is null when the user has not joined", () => {
    expect(findLadderStanding({ participants: [] }, "user")).toBeNull();
  });
});

describe("summariseLadderForUser", () => {
  it("counts completed matches and games awaiting approval", () => {
    const ladder = {
      status: "registrationClosed",
      createdAt: new Date(2026, 10, 1),
    } as unknown as Ladder;
    const summary = summariseLadderForUser(
      ladder,
      [
        match({ ladderMatchId: "done", matchStatus: "completed" }),
        match({ games: [pendingFromOpponent("g1")] }),
        match({ ladderMatchId: "other", participants: ["a", "b"] }),
      ],
      "user",
    );
    expect(summary.completedMatches).toBe(1);
    expect(summary.pendingApprovalCount).toBe(1);
    expect(summary.target?.awaitingApproval).toBe(true);
    expect(summary.isFinished).toBe(false);
  });
});
