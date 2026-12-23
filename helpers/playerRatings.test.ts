import {
  countSportsmanshipTags,
  getLadderPlayerRating,
  getLadderTeamRating,
  ladderMatchesPlayed,
} from "./playerRatings";

const now = new Date("2026-12-20T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const rating = (n: number, over: Record<string, unknown> = {}) => ({
  matchId: `m${n}`,
  ladderId: "L1",
  fromUserId: `opp${n}`,
  stars: 4,
  targetType: "player" as const,
  teamKey: null,
  at: daysAgo(n),
  ...over,
});

describe("ladderMatchesPlayed", () => {
  it("counts matches from the match log, falling back to wins and losses", () => {
    expect(ladderMatchesPlayed({ matchResultLog: ["W", "L", "W"], numberOfWins: 9 })).toBe(3);
    expect(ladderMatchesPlayed({ numberOfWins: 4, numberOfLosses: 2 })).toBe(6);
    expect(ladderMatchesPlayed(undefined)).toBe(0);
  });
});

describe("ladder ratings", () => {
  it("scores a player's ladder from their profile records and match log", () => {
    const profile = {
      userId: "user",
      sportsmanship: { history: [1, 2, 3, 4, 5].map((n) => rating(n)) },
    };
    const result = getLadderPlayerRating(
      profile,
      "L1",
      { matchResultLog: ["W", "W", "L", "W", "L", "W"] },
      now,
    );
    expect(result).toMatchObject({ status: "rated", sportsmanship: 80, overall: 94 });
  });

  it("scores a pair from both partners' records", () => {
    const pairRating = (n: number) =>
      rating(n, { targetType: "team", teamKey: "a_b", fromUserId: "opp" });
    const result = getLadderTeamRating(
      [
        { sportsmanship: { history: [1, 2, 3].map(pairRating) } },
        { sportsmanship: { history: [3, 4, 5].map(pairRating) } },
      ],
      "L1",
      { teamKey: "a_b", numberOfWins: 5, numberOfLosses: 1 },
      now,
    );
    expect(result).toMatchObject({ sportsmanshipRatings: 5, sportsmanship: 80 });
  });
});

describe("countSportsmanshipTags", () => {
  it("counts the wanted tags picked since a date, most picked first", () => {
    const profile = {
      sportsmanship: {
        history: [
          rating(1, { tags: ["Late", "Rude"] }),
          rating(2, { tags: ["Late", "On time"] }),
          rating(400, { tags: ["Rude"] }),
        ],
      },
    };
    expect(countSportsmanshipTags(profile, ["Late", "Rude"], daysAgo(365))).toEqual([
      { tag: "Late", count: 2 },
      { tag: "Rude", count: 1 },
    ]);
    expect(countSportsmanshipTags(undefined, ["Late"], daysAgo(365))).toEqual([]);
  });
});
