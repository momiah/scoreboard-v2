import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { getDoc } from "firebase/firestore";

import { LADDER_TEAM_ENTRY_STATUS } from "@shared/types";
import { LadderContext } from "../context/LadderContext";
import { useLadderTeamEntry } from "./useLadderTeamEntry";

const { __callables: callables } = jest.requireMock("firebase/functions");
const { __stripe: stripe } = jest.requireMock("@stripe/stripe-react-native");

const TEAM = { teamId: "T1", teamKey: "t1", playerIds: ["u1", "u2"], players: [] } as never;
const entry = (status: string, joined = false) => ({
  teamKey: "t1",
  teamId: "T1",
  playerIds: ["u1", "u2"],
  status,
  paidPlayerIds: status === LADDER_TEAM_ENTRY_STATUS.PAID ? ["u1", "u2"] : ["u1"],
  shares: { u1: 11, u2: 11 },
  currencyType: "GBP",
  joined,
});

const joinLadderAsTeam = jest.fn();

const render = () =>
  renderHook(() => useLadderTeamEntry(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <LadderContext.Provider value={{ joinLadderAsTeam } as never}>{children}</LadderContext.Provider>
    ),
  }).result;

const payShare = async () => {
  const result = render();
  let outcome;
  await act(async () => {
    outcome = await result.current.payShareAndJoin("L1", TEAM);
  });
  return outcome;
};

beforeEach(() => {
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_123";
  callables.createLadderEntryPayment = jest.fn(() =>
    Promise.resolve({
      data: {
        alreadyPaid: false,
        entrantKey: "t1",
        paymentIntentClientSecret: "pi_secret",
        customerId: "cus_1",
        customerEphemeralKeySecret: "ek_1",
        total: 11,
        currencyType: "GBP",
      },
    }),
  );
  callables.confirmLadderEntryPayment = jest.fn(() => Promise.resolve({ data: { status: "paid" } }));
  callables.refundLadderEntry = jest.fn(() => Promise.resolve({ data: { refunded: 11 } }));
  stripe.initPaymentSheet.mockReset().mockResolvedValue({});
  stripe.presentPaymentSheet.mockReset().mockResolvedValue({});
  joinLadderAsTeam.mockReset().mockResolvedValue({ success: true, alreadyJoined: false, conflict: false });
});

afterAll(() => {
  delete process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
});

describe("useLadderTeamEntry", () => {
  it("waits for the partner after the first share is paid, without joining", async () => {
    callables.getLadderTeamEntry = jest.fn(() =>
      Promise.resolve({ data: entry(LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER) }),
    );
    expect(await payShare()).toEqual({ status: "awaitingPartner" });
    expect(callables.createLadderEntryPayment).toHaveBeenCalledWith({ ladderId: "L1", teamId: "T1" });
    expect(joinLadderAsTeam).not.toHaveBeenCalled();
  });

  it("joins the team once the second share is paid", async () => {
    callables.getLadderTeamEntry = jest.fn(() => Promise.resolve({ data: entry(LADDER_TEAM_ENTRY_STATUS.PAID) }));
    expect(await payShare()).toEqual({ status: "joined" });
    expect(joinLadderAsTeam).toHaveBeenCalledWith("L1", TEAM);
  });

  it("refunds both shares when the ladder filled before the team could join", async () => {
    callables.getLadderTeamEntry = jest.fn(() => Promise.resolve({ data: entry(LADDER_TEAM_ENTRY_STATUS.PAID) }));
    joinLadderAsTeam.mockResolvedValue({ success: false, alreadyJoined: false, conflict: false, reason: "full" });
    expect(await payShare()).toEqual({ status: "joinFailed", reason: "full", refunded: true });
    expect(callables.refundLadderEntry).toHaveBeenCalledWith({ ladderId: "L1", entrantKey: "t1" });
  });

  it("keeps the shares for a retry when the join failed for another reason", async () => {
    callables.getLadderTeamEntry = jest.fn(() => Promise.resolve({ data: entry(LADDER_TEAM_ENTRY_STATUS.PAID) }));
    joinLadderAsTeam.mockResolvedValue({ success: false, alreadyJoined: false, conflict: false });
    expect(await payShare()).toEqual({ status: "joinFailed", reason: undefined, refunded: false });
    expect(callables.refundLadderEntry).not.toHaveBeenCalled();
  });

  it("does not join when the payment sheet was closed", async () => {
    stripe.presentPaymentSheet.mockResolvedValue({ error: { code: "Canceled", message: "Cancelled" } });
    expect(await payShare()).toEqual({ status: "cancelled" });
    expect(joinLadderAsTeam).not.toHaveBeenCalled();
  });

  it("loads the team entry with its team", async () => {
    callables.getLadderTeamEntry = jest.fn(() =>
      Promise.resolve({ data: entry(LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER) }),
    );
    (getDoc as jest.Mock).mockResolvedValue({ exists: () => true, id: "T1", data: () => ({ teamName: "Aces" }) });
    const result = render();
    let loaded;
    await act(async () => {
      loaded = await result.current.loadTeamEntry("L1");
    });
    expect(loaded).toEqual({
      entry: entry(LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER),
      team: { teamName: "Aces", teamId: "T1" },
    });
  });
});
