import { Linking } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import { getPrizeBankStatus, usePrizeBankAccount } from "./usePrizeBankAccount";

const { __callables: callables } = jest.requireMock("firebase/functions");

describe("getPrizeBankStatus", () => {
  it("is none without an account, checking until payouts are enabled, then ready", () => {
    expect(getPrizeBankStatus(null)).toBe("none");
    expect(getPrizeBankStatus({ userId: "u", stripeAccountId: "acct_1", payoutsEnabled: false } as never)).toBe(
      "checking",
    );
    expect(getPrizeBankStatus({ userId: "u", stripeAccountId: "acct_1", payoutsEnabled: true } as never)).toBe(
      "ready",
    );
  });
});

describe("usePrizeBankAccount", () => {
  it("opens Stripe's bank details page", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    callables.createPrizeBankLink = jest.fn(() =>
      Promise.resolve({ data: { url: "https://connect.stripe.com/setup/x", payoutsEnabled: false } }),
    );
    const { result } = renderHook(() => usePrizeBankAccount(undefined));
    await act(async () => {
      await result.current.openBankDetails();
    });
    expect(openURL).toHaveBeenCalledWith("https://connect.stripe.com/setup/x");
    expect(result.current.error).toBeNull();
  });

  it("shows the server's refusal", async () => {
    callables.createPrizeBankLink = jest.fn(() => Promise.reject(new Error("Payments aren't available yet")));
    const { result } = renderHook(() => usePrizeBankAccount(undefined));
    await act(async () => {
      await result.current.openBankDetails();
    });
    expect(result.current.error).toBe("Payments aren't available yet");
  });
});
