import React from "react";
import { render, waitFor } from "@testing-library/react-native";

jest.mock("../../context/UserContext", () => ({
  UserContext: require("react").createContext({}),
}));

import { UserContext } from "../../context/UserContext";
import LadderFamiliarity from "./LadderFamiliarity";

const users: Record<string, { username: string }> = {
  "seed-opponent-one": { username: "hyphen_player" },
  alice: { username: "alice_a" },
  bob: { username: "bob_b" },
};

const renderCard = (props: React.ComponentProps<typeof LadderFamiliarity>) => {
  const getUserById = jest.fn(async (userId: string) => users[userId] ?? null);
  const view = render(
    <UserContext.Provider value={{ getUserById } as never}>
      <LadderFamiliarity {...props} />
    </UserContext.Provider>,
  );
  return { ...view, getUserById };
};

describe("LadderFamiliarity", () => {
  it("looks up a singles opponent by their whole userId, hyphens included", async () => {
    const { findByText, getByText, getUserById } = renderCard({
      meetings: { "seed-opponent-one": 4 },
      noun: "player",
    });
    expect(await findByText("hyphen_player")).toBeTruthy();
    expect(getUserById).toHaveBeenCalledTimes(1);
    expect(getUserById).toHaveBeenCalledWith("seed-opponent-one");
    expect(getByText("4 played")).toBeTruthy();
    expect(getByText("Next 50% CP")).toBeTruthy();
  });

  it("names a doubles opponent from its team members", async () => {
    const { findByText, getUserById } = renderCard({
      meetings: { "alice-bob": 1 },
      noun: "team",
    });
    expect(await findByText("alice_a & bob_b")).toBeTruthy();
    await waitFor(() => expect(getUserById).toHaveBeenCalledTimes(2));
  });

  it("prefers the team's own name when one is given", async () => {
    const { findByText } = renderCard({
      meetings: { "alice-bob": 2 },
      noun: "team",
      teamNames: { "alice-bob": "The Smashers" },
    });
    expect(await findByText("The Smashers")).toBeTruthy();
  });
});
