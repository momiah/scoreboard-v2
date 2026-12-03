import React from "react";
import { render } from "@testing-library/react-native";
import moment from "moment";
import { LADDER_STATUS, LADDER_TYPE } from "@shared";
import type { Ladder } from "@shared/types";

import LadderPreSeasonNotice, {
  getPreSeasonNoticeBody,
} from "./LadderPreSeasonNotice";

const seasonStartsAt = moment().add(6, "days").startOf("day").add(9, "hours");

const ladder = (overrides: Partial<Ladder> = {}) =>
  ({
    ladderId: "L1",
    name: "North London",
    ladderType: LADDER_TYPE.SINGLES,
    status: LADDER_STATUS.REGISTRATION_OPEN,
    seasonStartsAt: seasonStartsAt.toDate(),
    participantCount: 100,
    ...overrides,
  }) as unknown as Ladder;

describe("LadderPreSeasonNotice", () => {
  it("says how many more are needed and that the start moves back", () => {
    expect(getPreSeasonNoticeBody(ladder())).toBe(
      "28 more players needed to start. If fewer than 128 players have joined by then, the season start moves back 14 days.",
    );
  });

  it("warns of cancellation once the start has moved back", () => {
    expect(
      getPreSeasonNoticeBody(
        ladder({
          ladderType: LADDER_TYPE.DOUBLES,
          participantCount: 127,
          seasonExtendedAt: new Date(),
        }),
      ),
    ).toBe(
      "1 more team needed to start. If fewer than 128 teams have joined by then, the ladder will be cancelled and any entry fees refunded in full.",
    );
  });

  it("confirms the start once enough have joined", () => {
    expect(getPreSeasonNoticeBody(ladder({ participantCount: 128 }))).toBe(
      "Enough players have joined. Matches open when the season starts.",
    );
  });

  it("shows the season start day", () => {
    const utils = render(<LadderPreSeasonNotice ladder={ladder()} />);
    expect(utils.getByTestId("ladder-preseason-title").props.children).toBe(
      `Season starts ${seasonStartsAt.format("ddd D MMM")}`,
    );
  });
});

describe("LadderPreSeasonNotice for a fill-up ladder", () => {
  const fillUp = (overrides: Partial<Ladder> = {}) =>
    ladder({
      entryFee: 0,
      startAtEntrants: 512,
      participantCount: 37,
      ...overrides,
    });

  it("shows the start target and how full the ladder is", () => {
    const utils = render(<LadderPreSeasonNotice ladder={fillUp()} />);
    expect(utils.getByTestId("ladder-preseason-title").props.children).toBe(
      "Starts when 512 players join",
    );
    expect(utils.getByTestId("ladder-fill-up-progress").props.children).toBe(
      "37 / 512 joined",
    );
  });

  it("shows how many more are needed, with no extra text", () => {
    const utils = render(<LadderPreSeasonNotice ladder={fillUp()} />);
    expect(
      utils.getByTestId("ladder-fill-up-progress-remaining").props.children,
    ).toBe("475 to go");
    expect(utils.queryByTestId("ladder-preseason-body")).toBeNull();
    expect(utils.getByTestId("ladder-fill-up-share")).toBeTruthy();
  });

  it("says it is starting once it has filled", () => {
    const utils = render(
      <LadderPreSeasonNotice ladder={fillUp({ participantCount: 512 })} />,
    );
    expect(
      utils.getByTestId("ladder-fill-up-progress-remaining").props.children,
    ).toBe("Starting soon");
  });

  it("starts paid ladders on their date", () => {
    const utils = render(
      <LadderPreSeasonNotice ladder={fillUp({ entryFee: 10 })} />,
    );
    expect(utils.queryByTestId("ladder-fill-up-progress")).toBeNull();
  });
});
