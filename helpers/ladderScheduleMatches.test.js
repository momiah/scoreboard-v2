import {
  getMyScheduleMatches,
  getOpenMatchmakingMatches,
  sortScheduleMatches,
} from "./ladderScheduleMatches";

const makeMatch = (overrides = {}) => ({
  ladderMatchId: "m1",
  court: {},
  bestOf: 5,
  matchDate: "01-05-2025",
  matchTime: { start: "18:00" },
  courtFee: 0,
  currencyType: "GBP",
  participants: [],
  games: [],
  matchStatus: "posted",
  shuttleType: "Feather",
  createdBy: "poster",
  createdAt: new Date(),
  ...overrides,
});

describe("getMyScheduleMatches", () => {
  const matches = [
    makeMatch({
      ladderMatchId: "accepted-mine",
      participants: ["poster", "me"],
      matchStatus: "accepted",
    }),
    makeMatch({
      ladderMatchId: "completed-mine",
      participants: ["me", "other"],
      matchStatus: "completed",
    }),
    makeMatch({
      ladderMatchId: "posted-mine",
      participants: ["me"],
      matchStatus: "posted",
    }),
    makeMatch({
      ladderMatchId: "accepted-not-mine",
      participants: ["a", "b"],
      matchStatus: "accepted",
    }),
  ];

  it("returns accepted and completed matches the user participates in", () => {
    const result = getMyScheduleMatches(matches, "me");
    expect(result.map((m) => m.ladderMatchId)).toEqual([
      "accepted-mine",
      "completed-mine",
    ]);
  });

  it("excludes posted matches and matches the user is not part of", () => {
    const ids = getMyScheduleMatches(matches, "me").map((m) => m.ladderMatchId);
    expect(ids).not.toContain("posted-mine");
    expect(ids).not.toContain("accepted-not-mine");
  });

  it("returns nothing without a userId", () => {
    expect(getMyScheduleMatches(matches, "")).toEqual([]);
  });

  it("preserves input order", () => {
    const ordered = [
      makeMatch({ ladderMatchId: "b", participants: ["me"], matchStatus: "accepted" }),
      makeMatch({ ladderMatchId: "a", participants: ["me"], matchStatus: "accepted" }),
    ];
    expect(getMyScheduleMatches(ordered, "me").map((m) => m.ladderMatchId)).toEqual([
      "b",
      "a",
    ]);
  });
});

describe("getOpenMatchmakingMatches", () => {
  const NOW = new Date(2025, 4, 10, 12, 0, 0); // 10-05-2025 midday

  it("never lists playoff matches", () => {
    const matches = [
      makeMatch({ ladderMatchId: "p1", matchStatus: "posted", matchDate: "10-05-2025" }),
      makeMatch({
        ladderMatchId: "leg",
        matchStatus: "posted",
        matchDate: "10-05-2025",
        playoffTieId: "r1-s0",
        playoffLeg: 1,
      }),
    ];
    expect(
      getOpenMatchmakingMatches(matches, NOW).map((m) => m.ladderMatchId),
    ).toEqual(["p1"]);
  });

  it("keeps only posted matches, preserving order", () => {
    const matches = [
      makeMatch({ ladderMatchId: "p1", matchStatus: "posted", matchDate: "10-05-2025" }),
      makeMatch({ ladderMatchId: "a1", matchStatus: "accepted", matchDate: "10-05-2025" }),
      makeMatch({ ladderMatchId: "p2", matchStatus: "posted", matchDate: "11-05-2025" }),
    ];
    expect(
      getOpenMatchmakingMatches(matches, NOW).map((m) => m.ladderMatchId),
    ).toEqual(["p1", "p2"]);
  });

  it("hides posted matches whose day is in the past", () => {
    const matches = [
      makeMatch({ ladderMatchId: "yesterday", matchDate: "09-05-2025" }),
      makeMatch({ ladderMatchId: "today", matchDate: "10-05-2025" }),
      makeMatch({ ladderMatchId: "tomorrow", matchDate: "11-05-2025" }),
    ];
    expect(
      getOpenMatchmakingMatches(matches, NOW).map((m) => m.ladderMatchId),
    ).toEqual(["today", "tomorrow"]);
  });

  it("removes a today match once its start time has passed", () => {
    const matches = [
      makeMatch({
        ladderMatchId: "past-slot",
        matchDate: "10-05-2025",
        matchTime: { start: "08:00" }, // NOW is midday → passed
      }),
      makeMatch({
        ladderMatchId: "future-slot",
        matchDate: "10-05-2025",
        matchTime: { start: "18:00" }, // still ahead of NOW
      }),
    ];
    expect(
      getOpenMatchmakingMatches(matches, NOW).map((m) => m.ladderMatchId),
    ).toEqual(["future-slot"]);
  });

  it("keeps posted matches with an unparseable date (defensive)", () => {
    const matches = [makeMatch({ ladderMatchId: "bad", matchDate: "" })];
    expect(
      getOpenMatchmakingMatches(matches, NOW).map((m) => m.ladderMatchId),
    ).toEqual(["bad"]);
  });
});

describe("sortScheduleMatches", () => {
  const now = new Date(2025, 4, 10, 15, 0);
  const ids = (list) => list.map((m) => m.ladderMatchId);

  it("puts today first, later days below, then past days most recent first", () => {
    const matches = [
      makeMatch({ ladderMatchId: "next-week", matchDate: "17-05-2025" }),
      makeMatch({ ladderMatchId: "last-week", matchDate: "03-05-2025" }),
      makeMatch({ ladderMatchId: "tomorrow", matchDate: "11-05-2025" }),
      makeMatch({ ladderMatchId: "yesterday", matchDate: "09-05-2025" }),
      makeMatch({ ladderMatchId: "today", matchDate: "10-05-2025" }),
    ];
    expect(ids(sortScheduleMatches(matches, now))).toEqual([
      "today",
      "tomorrow",
      "next-week",
      "yesterday",
      "last-week",
    ]);
  });

  it("keeps a today match at the top after its start time has passed", () => {
    const matches = [
      makeMatch({ ladderMatchId: "tomorrow", matchDate: "11-05-2025" }),
      makeMatch({
        ladderMatchId: "today-morning",
        matchDate: "10-05-2025",
        matchTime: { start: "09:00" },
      }),
    ];
    expect(ids(sortScheduleMatches(matches, now))).toEqual([
      "today-morning",
      "tomorrow",
    ]);
  });

  it("orders same-day matches by start time", () => {
    const matches = [
      makeMatch({
        ladderMatchId: "evening",
        matchDate: "12-05-2025",
        matchTime: { start: "19:30" },
      }),
      makeMatch({
        ladderMatchId: "morning",
        matchDate: "12-05-2025",
        matchTime: { start: "08:00" },
      }),
    ];
    expect(ids(sortScheduleMatches(matches, now))).toEqual([
      "morning",
      "evening",
    ]);
  });

  it("sorts by day when the time is missing and puts undated matches last", () => {
    const matches = [
      makeMatch({ ladderMatchId: "undated", matchDate: "not-a-date" }),
      makeMatch({
        ladderMatchId: "no-time",
        matchDate: "11-05-2025",
        matchTime: {},
      }),
      makeMatch({ ladderMatchId: "later", matchDate: "13-05-2025" }),
    ];
    expect(ids(sortScheduleMatches(matches, now))).toEqual([
      "no-time",
      "later",
      "undated",
    ]);
  });

  it("does not mutate the input", () => {
    const matches = [
      makeMatch({ ladderMatchId: "b", matchDate: "12-05-2025" }),
      makeMatch({ ladderMatchId: "a", matchDate: "11-05-2025" }),
    ];
    sortScheduleMatches(matches, now);
    expect(ids(matches)).toEqual(["b", "a"]);
  });
});
