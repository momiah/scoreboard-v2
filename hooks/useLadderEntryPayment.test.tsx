import { act, renderHook } from "@testing-library/react-native";

import { LADDER_ENTRY_FAILURE_REASON, LADDER_ENTRY_PAYMENT_STATUS } from "@shared/types";
import { useLadderEntryPayment, CARD_ALREADY_USED_MESSAGE, PAYMENTS_UNAVAILABLE_MESSAGE } from "./useLadderEntryPayment";

const { __callables: callables } = jest.requireMock("firebase/functions");
const { __stripe: stripe } = jest.requireMock("@stripe/stripe-react-native");

const PAYMENT = {
  alreadyPaid: false,
  entrantKey: "user-1",
  paymentIntentClientSecret: "pi_1_secret",
  customerId: "cus_1",
  customerEphemeralKeySecret: "ek_1",
  total: 22,
  currencyType: "GBP",
};

const pay = async (input = { ladderId: "L1" }) => {
  const { result } = renderHook(() => useLadderEntryPayment());
  let outcome;
  await act(async () => {
    outcome = await result.current.payLadderEntry(input);
  });
  return outcome;
};

beforeEach(() => {
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_123";
  callables.createLadderEntryPayment = jest.fn(() => Promise.resolve({ data: PAYMENT }));
  callables.confirmLadderEntryPayment = jest.fn(() => Promise.resolve({ data: { status: "paid" } }));
  callables.refundLadderEntry = jest.fn(() => Promise.resolve({ data: { refunded: true } }));
  stripe.initPaymentSheet.mockReset().mockResolvedValue({});
  stripe.presentPaymentSheet.mockReset().mockResolvedValue({});
});

afterAll(() => {
  delete process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
});

describe("useLadderEntryPayment", () => {
  it("opens the payment sheet and confirms the payment", async () => {
    expect(await pay({ ladderId: "L1", teamId: "T1" } as never)).toEqual({ status: "paid", entrantKey: "user-1" });
    expect(callables.createLadderEntryPayment).toHaveBeenCalledWith({ ladderId: "L1", teamId: "T1" });
    expect(stripe.initPaymentSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentIntentClientSecret: "pi_1_secret",
        customerId: "cus_1",
        customerEphemeralKeySecret: "ek_1",
        returnURL: "courtchamps://stripe-redirect",
      }),
    );
    expect(callables.confirmLadderEntryPayment).toHaveBeenCalledWith({ ladderId: "L1", entrantKey: "user-1" });
  });

  it("skips the sheet when the entry is already paid", async () => {
    callables.createLadderEntryPayment.mockResolvedValue({ data: { ...PAYMENT, alreadyPaid: true } });
    expect(await pay()).toEqual({ status: "paid", entrantKey: "user-1" });
    expect(stripe.presentPaymentSheet).not.toHaveBeenCalled();
  });

  it("reports a cancelled sheet without confirming", async () => {
    stripe.presentPaymentSheet.mockResolvedValue({ error: { code: "Canceled", message: "Cancelled" } });
    expect(await pay()).toEqual({ status: "cancelled" });
    expect(callables.confirmLadderEntryPayment).not.toHaveBeenCalled();
  });

  it("reports a declined card", async () => {
    stripe.presentPaymentSheet.mockResolvedValue({ error: { code: "Failed", message: "Your card was declined." } });
    expect(await pay()).toEqual({ status: "failed", message: "Your card was declined." });
  });

  it("reports a payment still processing", async () => {
    callables.confirmLadderEntryPayment.mockResolvedValue({ data: { status: "pending" } });
    expect(await pay()).toEqual({ status: "processing", entrantKey: "user-1" });
  });

  it("tells the user to use another card when theirs already paid for someone else's entry", async () => {
    callables.confirmLadderEntryPayment.mockResolvedValue({
      data: { status: LADDER_ENTRY_PAYMENT_STATUS.FAILED, reason: LADDER_ENTRY_FAILURE_REASON.CARD_ALREADY_USED },
    });
    expect(await pay()).toEqual({ status: "failed", message: CARD_ALREADY_USED_MESSAGE });
  });

  it("does nothing without a publishable key", async () => {
    process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = "";
    expect(await pay()).toEqual({ status: "failed", message: PAYMENTS_UNAVAILABLE_MESSAGE });
    expect(callables.createLadderEntryPayment).not.toHaveBeenCalled();
  });

  it("passes on the server's refusal", async () => {
    callables.createLadderEntryPayment.mockRejectedValue(new Error("This ladder is full"));
    expect(await pay()).toEqual({ status: "failed", message: "This ladder is full" });
  });

  it("refunds an entry", async () => {
    const { result } = renderHook(() => useLadderEntryPayment());
    let refunded;
    await act(async () => {
      refunded = await result.current.refundLadderEntry({ ladderId: "L1", entrantKey: "user-1" });
    });
    expect(refunded).toBe(true);
    expect(callables.refundLadderEntry).toHaveBeenCalledWith({ ladderId: "L1", entrantKey: "user-1" });
  });

  it("loads the team entry, withdraws it and reminds the partner", async () => {
    const entry = { teamKey: "t1", status: "awaitingPartner" };
    callables.getLadderTeamEntry = jest.fn(() => Promise.resolve({ data: entry }));
    callables.withdrawLadderTeamEntryPayment = jest.fn(() => Promise.resolve({ data: { refunded: 11 } }));
    callables.remindLadderTeamPartnerToPay = jest.fn(() =>
      Promise.resolve({ data: { reminded: false, remindAvailableAt: 1_700_000_000_000 } }),
    );
    const { result } = renderHook(() => useLadderEntryPayment());
    let loaded;
    let withdrawn;
    let reminded;
    await act(async () => {
      loaded = await result.current.getLadderTeamEntry("L1");
      withdrawn = await result.current.withdrawLadderTeamEntry({ ladderId: "L1", teamKey: "t1" });
      reminded = await result.current.remindLadderTeamPartner({ ladderId: "L1", teamKey: "t1" });
    });
    expect(loaded).toEqual(entry);
    expect(callables.getLadderTeamEntry).toHaveBeenCalledWith({ ladderId: "L1" });
    expect(withdrawn).toBe(true);
    expect(callables.withdrawLadderTeamEntryPayment).toHaveBeenCalledWith({ ladderId: "L1", teamKey: "t1" });
    expect(reminded).toEqual({ reminded: false, remindAvailableAt: 1_700_000_000_000 });
  });

  it("reports a refused withdrawal", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    callables.withdrawLadderTeamEntryPayment = jest.fn(() => Promise.reject(new Error("team_paid")));
    const { result } = renderHook(() => useLadderEntryPayment());
    let withdrawn;
    await act(async () => {
      withdrawn = await result.current.withdrawLadderTeamEntry({ ladderId: "L1", teamKey: "t1" });
    });
    expect(withdrawn).toBe(false);
  });
});
