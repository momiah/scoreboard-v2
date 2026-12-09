import React from "react";
import { render } from "@testing-library/react-native";

import MatchMedals from "./MatchMedals";

describe("MatchMedals", () => {
  it("lays the profile medals out as win streaks over Assassin, Long Distance and Bounty", () => {
    const { getByTestId } = render(
      <MatchMedals
        demonWin={1}
        winStreak3={2}
        winStreak5={4}
        winStreak7={6}
        longDistanceWin={7}
        bountyWin={3}
        showLadderBonusMedals
      />,
    );
    expect(getByTestId("win-streak-medals")).toHaveTextContent(
      /3 Win Streak\s*2\s*5 Win Streak\s*4\s*7 Win Streak\s*6/,
    );
    expect(getByTestId("ladder-bonus-medals")).toHaveTextContent(
      /Assassin\s*1\s*Long Distance\s*7\s*Bounty\s*3/,
    );
  });

  it("keeps the single row of four elsewhere", () => {
    expect(
      render(<MatchMedals longDistanceWin={7} />).queryByTestId(
        "ladder-bonus-medals",
      ),
    ).toBeNull();
    expect(
      render(<MatchMedals />).queryByTestId("win-streak-medals"),
    ).toBeNull();
  });
});
