import React from "react";
import { render } from "@testing-library/react-native";

import MatchMedals from "./MatchMedals";

describe("MatchMedals", () => {
  it("adds a Long Distance and Bounty row under the medals on the profile", () => {
    const { getByTestId, getByText } = render(
      <MatchMedals
        demonWin={1}
        winStreak3={2}
        longDistanceWin={7}
        bountyWin={3}
        showLadderBonusMedals
      />,
    );
    const row = getByTestId("ladder-bonus-medals");
    expect(row).toHaveTextContent(/Long Distance\s*7\s*Bounty\s*3/);
    expect(getByText("Assassin")).toBeTruthy();
  });

  it("leaves the row out elsewhere", () => {
    expect(
      render(<MatchMedals longDistanceWin={7} />).queryByTestId(
        "ladder-bonus-medals",
      ),
    ).toBeNull();
  });
});
