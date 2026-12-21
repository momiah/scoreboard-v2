import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import { doc, onSnapshot } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";

import { PAYMENT_ACCOUNTS_COLLECTION } from "@shared/types";
import type { PaymentAccount } from "@shared/types";
import { db } from "../services/firebase.config";

export type PrizeBankStatus = "none" | "checking" | "ready";

export type PrizeCashWaiting = {
  payoutId: string;
  ladderId: string;
  ladderName: string;
  cash: number;
  currencyType: string;
  cashStatus: string;
  claimDeadline: number | null;
};

/** Prize cash the user has won that has not reached their bank yet; [] when it can't be loaded. */
export const fetchPrizeCashWaiting = async (): Promise<PrizeCashWaiting[]> => {
  try {
    const { data } = await httpsCallable(getFunctions(), "getPrizeCashWaiting")({});
    return (data as { items: PrizeCashWaiting[] }).items ?? [];
  } catch (loadError) {
    console.error("Loading waiting prize cash failed:", loadError);
    return [];
  }
};

export const getPrizeBankStatus = (account: PaymentAccount | null): PrizeBankStatus =>
  account?.payoutsEnabled ? "ready" : account?.stripeAccountId ? "checking" : "none";

/**
 * The bank account cash prizes are paid to: its status, a Stripe-hosted page
 * to add or update it, and a refresh when the user comes back to the app.
 */
export const usePrizeBankAccount = (userId: string | undefined) => {
  const [account, setAccount] = useState<PaymentAccount | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const awaitingReturn = useRef(false);

  useEffect(() => {
    if (!userId) {
      setAccount(null);
      return;
    }
    return onSnapshot(
      doc(db, PAYMENT_ACCOUNTS_COLLECTION, userId),
      (snapshot) => setAccount((snapshot.data() as PaymentAccount) ?? null),
      () => setAccount(null),
    );
  }, [userId]);

  const refresh = useCallback(async () => {
    try {
      const { data } = await httpsCallable(getFunctions(), "refreshPrizeBankAccount")({});
      const { payoutsEnabled } = data as { payoutsEnabled: boolean };
      setAccount((current) => (current ? { ...current, payoutsEnabled } : current));
    } catch (refreshError) {
      console.error("Refreshing prize bank account failed:", refreshError);
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !awaitingReturn.current) return;
      awaitingReturn.current = false;
      refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const openBankDetails = useCallback(async () => {
    setError(null);
    setOpening(true);
    try {
      const { data } = await httpsCallable(getFunctions(), "createPrizeBankLink")({});
      awaitingReturn.current = true;
      await Linking.openURL((data as { url: string }).url);
    } catch (openError) {
      awaitingReturn.current = false;
      setError(
        (openError as { message?: string })?.message ||
          "Couldn't open the bank details page. Please try again.",
      );
    } finally {
      setOpening(false);
    }
  }, []);

  return { status: getPrizeBankStatus(account), opening, error, openBankDetails, refresh };
};
