import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock("expo-blur", () => ({
  BlurView: require("react-native").View,
}));
jest.mock("../../context/LadderContext", () => ({
  LadderContext: require("react").createContext({}),
}));
jest.mock("../../context/UserContext", () => ({
  UserContext: require("react").createContext({}),
}));
jest.mock("../../helpers/ladderEligibility", () => ({
  checkLadderEligibility: jest.fn(() => Promise.resolve(null)),
}));
const mockPay = jest.fn();
const mockRefund = jest.fn();
jest.mock("../../hooks/useLadderEntryPayment", () => ({
  useLadderEntryPayment: () => ({
    paying: false,
    payLadderEntry: (...args: unknown[]) => mockPay(...args),
    refundLadderEntry: (...args: unknown[]) => mockRefund(...args),
  }),
}));

import JoinLadderModal from "./JoinLadderModal";

const { LadderContext } = jest.requireMock("../../context/LadderContext");
const { UserContext } = jest.requireMock("../../context/UserContext");

const USER = { userId: "user-1" };
const ladderOf = (entryFee: number) =>
  ({
    ladderId: "L1",
    name: "Test Ladder",
    ladderType: "Singles",
    entryFee,
    currencyType: "GBP",
  }) as never;

const renderModal = (entryFee: number, joinLadder: jest.Mock) =>
  render(
    <UserContext.Provider value={{ currentUser: USER }}>
      <LadderContext.Provider value={{ joinLadder }}>
        <JoinLadderModal modalVisible setModalVisible={jest.fn()} ladder={ladderOf(entryFee)} />
      </LadderContext.Provider>
    </UserContext.Provider>,
  );

const tapPay = (screen: ReturnType<typeof render>) => {
  fireEvent.press(screen.getByTestId("join-ladder-terms"));
  fireEvent.press(screen.getByTestId("join-ladder-confirm"));
};

beforeEach(() => {
  mockPay.mockReset();
  mockRefund.mockReset().mockResolvedValue(true);
});

describe("JoinLadderModal on a paid ladder", () => {
  it("takes the place once the payment succeeds", async () => {
    mockPay.mockResolvedValue({ status: "paid", entrantKey: "user-1" });
    const joinLadder = jest.fn(() => Promise.resolve({ success: true }));
    const screen = renderModal(20, joinLadder);
    tapPay(screen);
    await waitFor(() => expect(screen.getByTestId("join-ladder-confirmation")).toBeTruthy());
    expect(mockPay).toHaveBeenCalledWith({ ladderId: "L1" });
    expect(joinLadder).toHaveBeenCalledWith("L1", USER);
    expect(mockRefund).not.toHaveBeenCalled();
  });

  it("refunds the payment when the place can't be taken", async () => {
    mockPay.mockResolvedValue({ status: "paid", entrantKey: "user-1" });
    const joinLadder = jest.fn(() => Promise.resolve({ success: false, reason: "full" }));
    const screen = renderModal(20, joinLadder);
    tapPay(screen);
    await waitFor(() =>
      expect(screen.getByTestId("join-ladder-error").props.children).toBe(
        "This ladder is full. Your payment has been refunded in full.",
      ),
    );
    expect(mockRefund).toHaveBeenCalledWith({ ladderId: "L1", entrantKey: "user-1" });
  });

  it("does not join when the payment sheet is cancelled", async () => {
    mockPay.mockResolvedValue({ status: "cancelled" });
    const joinLadder = jest.fn();
    const screen = renderModal(20, joinLadder);
    tapPay(screen);
    await waitFor(() => expect(mockPay).toHaveBeenCalled());
    expect(joinLadder).not.toHaveBeenCalled();
    expect(screen.queryByTestId("join-ladder-error")).toBeNull();
  });

  it("shows why a payment failed", async () => {
    mockPay.mockResolvedValue({ status: "failed", message: "Your card was declined." });
    const joinLadder = jest.fn();
    const screen = renderModal(20, joinLadder);
    tapPay(screen);
    await waitFor(() =>
      expect(screen.getByTestId("join-ladder-error").props.children).toBe("Your card was declined."),
    );
    expect(joinLadder).not.toHaveBeenCalled();
  });
});

describe("JoinLadderModal on a free ladder", () => {
  it("joins without a payment", async () => {
    const joinLadder = jest.fn(() => Promise.resolve({ success: true }));
    const screen = renderModal(0, joinLadder);
    tapPay(screen);
    await waitFor(() => expect(screen.getByTestId("join-ladder-confirmation")).toBeTruthy());
    expect(mockPay).not.toHaveBeenCalled();
    expect(screen.queryByTestId("join-ladder-refund-note")).toBeNull();
  });
});
