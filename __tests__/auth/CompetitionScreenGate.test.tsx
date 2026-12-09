/* eslint-disable @typescript-eslint/no-require-imports */
import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { useFocusEffect } from "@react-navigation/native";
import { onSnapshot } from "firebase/firestore";

import CompetitionsScreen from "../../screens/Competition/CompetitionScreen";
import { LeagueContext } from "../../context/LeagueContext";
import { LadderContext } from "../../context/LadderContext";
import { UserContext } from "../../context/UserContext";
import { m, mockNavigation } from "./testUtils";

jest.mock("../../components/Modals/AddCompetitionModal", () => {
  const { Text } = require("react-native");
  return function MockAddCompetitionModal() {
    return <Text testID="add-competition-modal">modal</Text>;
  };
});

const ladderContext = {
  fetchLadders: jest.fn(async () => [] as unknown[]),
  fetchLadderParticipants: jest.fn(
    async (_ladderId?: unknown) => [] as unknown[],
  ),
  fetchLadderTeams: jest.fn(async () => [] as unknown[]),
  fetchLadderMatches: jest.fn(async () => [] as unknown[]),
};

const renderScreen = (currentUser: unknown) =>
  render(
    <UserContext.Provider
      value={{ currentUser, notifications: [], authInitializing: false }}
    >
      <LeagueContext.Provider
        value={{} as React.ContextType<typeof LeagueContext>}
      >
        <LadderContext.Provider
          value={
            ladderContext as unknown as React.ContextType<typeof LadderContext>
          }
        >
          <CompetitionsScreen />
        </LadderContext.Provider>
      </LeagueContext.Provider>
    </UserContext.Provider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  ladderContext.fetchLadders.mockResolvedValue([]);
  ladderContext.fetchLadderParticipants.mockResolvedValue([]);
  ladderContext.fetchLadderMatches.mockResolvedValue([]);
  // Run focus effects like a mounted, focused screen.
  m(useFocusEffect).mockImplementation((effect: () => void) =>
    React.useEffect(effect, [effect]),
  );
  // Every competitions listener reports an empty list straight away.
  m(onSnapshot).mockImplementation(
    (_query: unknown, onNext: (...args: unknown[]) => void) => {
      onNext({ docs: [] });
      return () => undefined;
    },
  );
});

it("sends signed-out users to Login from the add button", async () => {
  const utils = renderScreen(null);
  await act(async () => {
    fireEvent.press(utils.getByText("add"));
  });
  expect(mockNavigation().navigate).toHaveBeenCalledWith("Login");
  expect(utils.queryByTestId("add-competition-modal")).toBeNull();
});

it("opens the add competition modal for signed-in users", async () => {
  const utils = renderScreen({ userId: "uid-1" });
  await act(async () => {
    fireEvent.press(utils.getByText("add"));
  });
  expect(mockNavigation().navigate).not.toHaveBeenCalledWith("Login");
  expect(utils.getByTestId("add-competition-modal")).toBeTruthy();
});

it("lists a joined ladder and opens its Schedule on the match awaiting approval", async () => {
  ladderContext.fetchLadders.mockResolvedValue([
    {
      ladderId: "ladder-1",
      name: "Test Ladder",
      ladderType: "Singles",
      status: "registrationClosed",
      city: "London",
      createdAt: new Date(),
    },
    {
      ladderId: "ladder-2",
      name: "Not Joined",
      ladderType: "Singles",
      status: "registrationClosed",
      createdAt: new Date(),
    },
  ]);
  ladderContext.fetchLadderParticipants.mockImplementation(
    async (ladderId: unknown) =>
      ladderId === "ladder-1"
        ? [{ userId: "uid-1", numberOfWins: 1, competitionXP: 10 }]
        : [],
  );
  ladderContext.fetchLadderMatches.mockResolvedValue([
    {
      ladderMatchId: "match-1",
      matchDate: "10-12-2026",
      matchTime: { start: "18:00" },
      participants: ["uid-1", "uid-2"],
      matchStatus: "accepted",
      bestOf: 3,
      games: [
        {
          gameId: "g1",
          team1: { player1: { userId: "uid-1" } },
          team2: { player1: { userId: "uid-2" } },
          approvalStatus: "pending",
          reporter: "uid-2",
        },
      ],
    },
  ]);

  const utils = renderScreen({ userId: "uid-1" });
  const item = await utils.findByTestId("competition-item-ladder-1");
  expect(utils.queryByTestId("competition-item-ladder-2")).toBeNull();
  expect(utils.getByText("1 game awaiting approval")).toBeTruthy();

  await act(async () => {
    fireEvent.press(item);
  });
  expect(mockNavigation().navigate).toHaveBeenCalledWith("Ladder", {
    ladderId: "ladder-1",
    tab: "Schedule",
    highlightMatchId: "match-1",
    highlightColor: "#FFA500",
  });
});
