import { LADDER_TEAM_ENTRY_NOTIFICATION_ACTION } from "@shared/types";

import { getLadderNotificationRoute } from "./ladderNotificationRoute";

describe("getLadderNotificationRoute", () => {
  it("opens the team entry screen for a partner's pay-your-share notification", () => {
    expect(
      getLadderNotificationRoute({
        ladderId: "L1",
        tab: "Summary",
        action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
      }),
    ).toEqual({ name: "LadderTeamEntry", params: { ladderId: "L1" } });
  });

  it("still opens a playoff tie", () => {
    expect(getLadderNotificationRoute({ ladderId: "L1", tieId: "r1-s1", tab: "Playoffs" })).toEqual({
      name: "PlayoffMatchDetails",
      params: { ladderId: "L1", tieId: "r1-s1" },
    });
  });

  it("leaves everything else to the usual routing", () => {
    expect(getLadderNotificationRoute({ ladderId: "L1", tab: "Summary" })).toBeNull();
    expect(getLadderNotificationRoute({ action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION })).toBeNull();
    expect(getLadderNotificationRoute(undefined)).toBeNull();
  });
});
