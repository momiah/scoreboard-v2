import { notificationTypes } from "@shared";
import {
  getNotificationDestination,
  openPushNotification,
} from "./notificationDestination";

const pushTarget = (data: Record<string, unknown>) => {
  const dispatch = jest.fn();
  openPushNotification({ dispatch }, data);
  return dispatch.mock.calls[0][0].payload;
};

describe("getNotificationDestination", () => {
  it("opens the feedback screen for a match rating notice, from the inbox or a push", () => {
    const data = { ladderId: "ladder-1", matchId: "match-1" };
    const destination = {
      route: "MatchFeedback",
      params: { ladderId: "ladder-1", matchId: "match-1" },
    };
    expect(
      getNotificationDestination(notificationTypes.INFORMATION.LADDER_MATCH_RATING.TYPE, data),
    ).toEqual(destination);
    expect(
      pushTarget({ ...data, type: notificationTypes.INFORMATION.LADDER_MATCH_RATING.TYPE }),
    ).toMatchObject({ name: "Competitions", params: { screen: "MatchFeedback" } });
  });

  it("opens the club a club notice is about", () => {
    expect(
      getNotificationDestination(notificationTypes.INFORMATION.CLUB.TYPE, {
        clubId: "club-1",
      }),
    ).toEqual({ route: "Club", params: { clubId: "club-1" } });
  });

  it("opens a league on its scoreboard", () => {
    expect(
      getNotificationDestination(notificationTypes.INFORMATION.LEAGUE.TYPE, {
        leagueId: "league-1",
      }),
    ).toEqual({
      route: "League",
      params: { leagueId: "league-1", tab: "Scoreboard" },
    });
  });

  it("has no destination without the id it needs, or for an action", () => {
    expect(
      getNotificationDestination(notificationTypes.INFORMATION.CLUB.TYPE, {}),
    ).toBeNull();
    expect(
      getNotificationDestination(notificationTypes.ACTION.INVITE.CLUB, {
        clubId: "club-1",
      }),
    ).toBeNull();
  });
});

describe("ladder notifications", () => {
  const LADDER = notificationTypes.INFORMATION.LADDER.TYPE;

  it("opens the ladder on its tab, highlighting the match", () => {
    expect(
      getNotificationDestination(LADDER, {
        ladderId: "l-1",
        tab: "Summary",
        matchId: "m-1",
      }),
    ).toEqual({
      route: "Ladder",
      params: { ladderId: "l-1", tab: "Summary", highlightMatchId: "m-1" },
    });
  });

  it("opens a playoff tie screen for a notification on the Playoffs tab", () => {
    expect(
      pushTarget({
        type: LADDER,
        ladderId: "l-1",
        tieId: "r1-s0",
        tab: "Playoffs",
      }),
    ).toEqual({
      name: "Competitions",
      params: {
        screen: "PlayoffMatchDetails",
        params: { ladderId: "l-1", tieId: "r1-s0" },
        initial: false,
      },
    });
  });
});

describe("openPushNotification", () => {
  it("opens a tournament from its push, above the Competitions list", () => {
    expect(
      pushTarget({
        type: notificationTypes.INFORMATION.TOURNAMENT.TYPE,
        tournamentId: "t-1",
      }),
    ).toEqual({
      name: "Competitions",
      params: {
        screen: "Tournament",
        params: { tournamentId: "t-1" },
        initial: false,
      },
    });
  });

  it("opens Notifications for an invite, a join request or a game to approve", () => {
    for (const type of [
      notificationTypes.ACTION.INVITE.CLUB,
      notificationTypes.ACTION.INVITE.LEAGUE,
      notificationTypes.ACTION.JOIN_REQUEST.CLUB,
      notificationTypes.ACTION.ADD_GAME.LEAGUE,
    ]) {
      expect(
        pushTarget({ type, clubId: "c", leagueId: "l" }).params.screen,
      ).toBe("Notifications");
    }
  });

  it("opens Notifications for an app notice", () => {
    expect(
      pushTarget({ type: notificationTypes.INFORMATION.APP.TYPE }).params
        .screen,
    ).toBe("Notifications");
  });
});
