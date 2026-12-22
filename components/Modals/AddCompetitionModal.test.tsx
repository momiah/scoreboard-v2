import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import * as Navigation from "@react-navigation/native";
import AddCompetitionModal from "./AddCompetitionModal";

jest.mock("./AddClubModal", () => () => null);
jest.mock("./AddLeagueModal", () => () => null);
jest.mock("./AddTournamentModal", () => () => null);

const { __mockNavigation: navigation } = Navigation as unknown as {
  __mockNavigation: { navigate: jest.Mock };
};

describe("AddCompetitionModal", () => {
  it("closes and opens the Ladders list from Join a Ladder", () => {
    const setModalVisible = jest.fn();
    const { getByTestId, getByText } = render(
      <AddCompetitionModal modalVisible setModalVisible={setModalVisible} />,
    );
    getByText("Join a Ladder");
    fireEvent.press(getByTestId("add-competition-join-ladder"));
    expect(setModalVisible).toHaveBeenCalledWith(false);
    expect(navigation.navigate).toHaveBeenCalledWith("LadderPreRegistrations");
  });
});
