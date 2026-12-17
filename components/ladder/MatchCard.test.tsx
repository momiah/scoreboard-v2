import React from "react";
import { render } from "@testing-library/react-native";

import MatchCard from "./MatchCard";

const match = (overrides: Record<string, unknown> = {}) =>
  ({
    ladderMatchId: "m1",
    court: { courtId: "c1", courtName: "Bethnal Green" },
    bestOf: 7,
    matchDate: "18-10-2026",
    matchTime: { start: "18:00" },
    courtFee: 0,
    currencyType: "GBP",
    participants: [],
    games: [],
    matchStatus: "posted",
    shuttleType: "Feather",
    createdBy: "u1",
    createdAt: new Date(),
    ...overrides,
  }) as never;

describe("MatchCard", () => {
  it("shows the court and date", () => {
    const { getByText } = render(<MatchCard match={match()} />);
    expect(getByText(/Bethnal Green/)).toBeTruthy();
    expect(getByText("18 Oct")).toBeTruthy();
  });

  it("shows the full address in the lobby and only the city in lists", () => {
    const court = {
      courtId: "c1",
      courtName: "Bethnal Green",
      location: {
        address: "1 Test Street",
        city: "London",
        postCode: "E2 0AA",
      },
    };
    expect(
      render(
        <MatchCard match={match({ court })} flat testID="card" />,
      ).getByTestId("card-address"),
    ).toHaveTextContent("1 Test Street, London, E2 0AA");
    expect(
      render(<MatchCard match={match({ court })} testID="card" />).getByTestId(
        "card-address",
      ),
    ).toHaveTextContent(/^London$/);
  });

  it("shows the court fee on ladder matches but not on playoff matches", () => {
    expect(
      render(<MatchCard match={match()} />).getByText("No court fee"),
    ).toBeTruthy();
    expect(
      render(
        <MatchCard match={match({ playoffTieId: "r1-s0" })} />,
      ).queryByText("No court fee"),
    ).toBeNull();
  });

  it("can hide the court fee", () => {
    expect(
      render(<MatchCard match={match()} showCourtFee={false} />).queryByText(
        "No court fee",
      ),
    ).toBeNull();
  });

  it("can hide the best-of tag", () => {
    expect(
      render(<MatchCard match={match()} />).getByText("Best of 7"),
    ).toBeTruthy();
    expect(
      render(<MatchCard match={match()} showBestOf={false} />).queryByText(
        "Best of 7",
      ),
    ).toBeNull();
  });

  it("shows long-distance and bounty pills on the card", () => {
    const { getByTestId, getByText } = render(
      <MatchCard
        match={match({ courtFee: 5 })}
        testID="card"
        bonuses={{ distanceMiles: 26.4, distanceMultiplier: 3, bountyXp: 80 }}
      />,
    );
    expect(getByTestId("card-bonus-distance")).toHaveTextContent("×3 CP26 mi");
    expect(getByTestId("card-bonus-bounty")).toHaveTextContent("+80 CP");
    expect(getByText(/Court Fee/)).toBeTruthy();
  });

  it("shows only the bonus that applies, with half multipliers", () => {
    const { getByTestId, queryByTestId } = render(
      <MatchCard
        match={match()}
        testID="card"
        bonuses={{ distanceMiles: 21, distanceMultiplier: 2.5, bountyXp: 0 }}
      />,
    );
    expect(getByTestId("card-bonus-distance")).toHaveTextContent(
      "×2.5 CP21 mi",
    );
    expect(queryByTestId("card-bonus-bounty")).toBeNull();
  });

  it("shows no bonus row without bonuses or on the match header", () => {
    expect(
      render(<MatchCard match={match()} testID="card" />).queryByTestId(
        "card-bonus",
      ),
    ).toBeNull();
    expect(
      render(
        <MatchCard
          match={match()}
          flat
          testID="card"
          bonuses={{ distanceMiles: 30, distanceMultiplier: 3, bountyXp: 50 }}
        />,
      ).queryByTestId("card-bonus"),
    ).toBeNull();
  });
});
