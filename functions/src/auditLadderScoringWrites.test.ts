import { getServerOnlyChanges } from "./auditLadderScoringWrites";

describe("getServerOnlyChanges", () => {
  it("names the scoring and check-in fields a write changed", () => {
    expect(
      getServerOnlyChanges(
        { games: [], checkIn: undefined, matchStatus: "accepted" },
        { games: [{ gameId: "g1" } as never], checkIn: { checkedInBy: ["a"] } as never, matchStatus: "accepted" },
      ),
    ).toEqual(["games", "checkIn"]);
  });

  it("flags a move to completed", () => {
    expect(getServerOnlyChanges({ matchStatus: "accepted" }, { matchStatus: "completed" })).toEqual([
      "matchStatus",
    ]);
  });

  it("ignores lifecycle writes such as cancelling or rescheduling", () => {
    expect(
      getServerOnlyChanges(
        { matchStatus: "accepted", matchDate: "20-12-2026" },
        { matchStatus: "cancelled", matchDate: "21-12-2026" },
      ),
    ).toEqual([]);
  });
});
