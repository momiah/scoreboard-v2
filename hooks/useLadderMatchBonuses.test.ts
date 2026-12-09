jest.mock("../context/LadderContext", () => ({
  LadderContext: require("react").createContext({}),
}));

import { buildEntrants, getMatchBonusesForUser } from "./useLadderMatchBonuses";

const MILE_IN_LATITUDE = 1 / 69.05;
const homeCourt = (milesNorth: number) => ({
  courtId: `c${milesNorth}`,
  courtName: `Court ${milesNorth}`,
  location: {
    latitude: 51.5 + milesNorth * MILE_IN_LATITUDE,
    longitude: -0.12,
  },
});

const match = (overrides: Record<string, unknown> = {}) =>
  ({
    ladderMatchId: "m1",
    participants: ["poster"],
    matchStatus: "posted",
    createdBy: "poster",
    ...overrides,
  }) as never;

const singles = buildEntrants(false, "me", [
  { userId: "me", homeCourt: homeCourt(0), matchResultLog: [] },
  {
    userId: "poster",
    homeCourt: homeCourt(16),
    matchResultLog: ["W", "W", "W", "W", "W"],
  },
  { userId: "near", homeCourt: homeCourt(2), matchResultLog: ["W"] },
] as never);

describe("getMatchBonusesForUser", () => {
  it("prices a posted singles match against the poster", () => {
    const bonuses = getMatchBonusesForUser(match(), false, "me", singles);
    expect(bonuses?.distanceMultiplier).toBe(2);
    expect(bonuses?.bountyXp).toBe(80);
  });

  it("returns nothing when neither bonus applies", () => {
    expect(
      getMatchBonusesForUser(
        match({ participants: ["near"], createdBy: "near" }),
        false,
        "me",
        singles,
      ),
    ).toBeNull();
  });

  it("shows a completed match's recorded bonuses from the user's side", () => {
    const completed = match({
      matchStatus: "completed",
      participants: ["poster", "me"],
      matchBonuses: {
        distanceMiles: 16.2,
        distanceMultiplier: 2,
        bountyXp: { me: 80, poster: 0 },
      },
    });
    expect(getMatchBonusesForUser(completed, false, "me", singles)).toEqual({
      distanceMiles: 16.2,
      distanceMultiplier: 2,
      bountyXp: 80,
    });
    expect(
      getMatchBonusesForUser(completed, false, "poster", singles)?.bountyXp,
    ).toBe(0);
  });

  it("drops bonuses on playoff, unrecorded finished and signed-out matches", () => {
    expect(
      getMatchBonusesForUser(
        match({ playoffTieId: "t" }),
        false,
        "me",
        singles,
      ),
    ).toBeNull();
    expect(
      getMatchBonusesForUser(
        match({ matchStatus: "completed", participants: ["poster", "me"] }),
        false,
        "me",
        singles,
      ),
    ).toBeNull();
    expect(
      getMatchBonusesForUser(match(), false, undefined, singles),
    ).toBeNull();
  });

  it("uses the user's team and the other team in doubles", () => {
    const doubles = buildEntrants(true, "me", [
      {
        teamKey: "me-partner",
        playerIds: ["me", "partner"],
        homeCourt: homeCourt(0),
        matchResultLog: [],
      },
      {
        teamKey: "x-y",
        playerIds: ["x", "y"],
        homeCourt: homeCourt(26),
        matchResultLog: ["W", "W", "W"],
      },
    ] as never);
    const bonuses = getMatchBonusesForUser(
      match({
        participants: ["x", "y", "me", "partner"],
        matchStatus: "accepted",
        teams: [
          { teamId: "t1", teamKey: "x-y", playerIds: ["x", "y"] },
          { teamId: "t2", teamKey: "me-partner", playerIds: ["me", "partner"] },
        ],
      }),
      true,
      "me",
      doubles,
    );
    expect(bonuses?.distanceMultiplier).toBe(3);
    expect(bonuses?.bountyXp).toBe(50);
  });
});
