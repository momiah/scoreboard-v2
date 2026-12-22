import { useCallback, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { useStripe } from "@stripe/stripe-react-native";

import { LADDER_ENTRY_FAILURE_REASON, LADDER_ENTRY_PAYMENT_STATUS } from "@shared/types";
import type {
  LadderEntryFailureReason,
  LadderEntryPaymentStatus,
  LadderEntryRefundReason,
  LadderTeamEntryStatus,
} from "@shared/types";
import {
  STRIPE_MERCHANT_NAME,
  STRIPE_RETURN_URL,
  isStripeConfigured,
} from "../services/stripe";

export const PAYMENTS_UNAVAILABLE_MESSAGE = "Payments aren't available yet. Please try again later.";

export const CARD_ALREADY_USED_MESSAGE =
  "This card has already paid for someone else's entry in this ladder, so you haven't been charged. Please pay with a different card.";

interface CreateLadderEntryPaymentResult {
  alreadyPaid: boolean;
  entrantKey: string;
  paymentIntentClientSecret?: string;
  customerId?: string;
  customerEphemeralKeySecret?: string;
  total: number;
  currencyType: string;
}

/** A doubles team's entry where at least one partner has paid (from getLadderTeamEntry). */
export interface LadderTeamEntry {
  teamKey: string;
  teamId: string | null;
  playerIds: string[];
  status: LadderTeamEntryStatus;
  paidPlayerIds: string[];
  shares: Record<string, number>;
  currencyType: string;
  joined: boolean;
  /** When the user may next remind their partner to pay (ms), or null if they may now. */
  remindAvailableAt: number | null;
}

export interface LadderTeamReminder {
  reminded: boolean;
  remindAvailableAt: number | null;
}

/** A doubles place the user's partner has paid towards and the user still owes a share of. */
export interface PendingLadderTeamShare {
  ladderId: string;
  ladderName: string;
  teamKey: string;
  teamId: string | null;
  partnerId: string;
  partnerName: string;
}

export const fetchPendingLadderTeamShares = async (): Promise<PendingLadderTeamShare[]> => {
  try {
    return (await httpsCallable(getFunctions(), "getPendingLadderTeamShares")()).data as PendingLadderTeamShare[];
  } catch (error) {
    console.error("Loading pending team shares failed:", error);
    return [];
  }
};

/** One of the user's ladder entry payments (getLadderPaymentHistory). */
export interface LadderPaymentHistoryItem {
  id: string;
  ladderId: string;
  ladderName: string;
  doubles: boolean;
  status: LadderEntryPaymentStatus;
  entryFee: number;
  platformFee: number;
  total: number;
  currencyType: string;
  refundedAmount: number | null;
  refundReason: LadderEntryRefundReason | null;
  /** When it was paid, or last changed if it never was (ms). */
  at: number;
  refundedAt: number | null;
}

/** The user's ladder entry payments, newest first; null when they couldn't be loaded. */
export const fetchLadderPaymentHistory = async (): Promise<LadderPaymentHistoryItem[] | null> => {
  try {
    return (await httpsCallable(getFunctions(), "getLadderPaymentHistory")()).data as LadderPaymentHistoryItem[];
  } catch (error) {
    console.error("Loading payment history failed:", error);
    return null;
  }
};

export type LadderEntryPaymentOutcome =
  | { status: "paid"; entrantKey: string }
  | { status: "processing"; entrantKey: string }
  | { status: "cancelled" }
  | { status: "failed"; message: string };

const errorMessage = (error: unknown, fallback: string): string =>
  (error as { message?: string })?.message || fallback;

/**
 * Takes a paid ladder's entry fee through the Stripe payment sheet. The place
 * itself is taken by the existing join once the outcome is "paid".
 */
export const useLadderEntryPayment = () => {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [paying, setPaying] = useState(false);

  const payLadderEntry = useCallback(
    async ({
      ladderId,
      teamId,
    }: {
      ladderId: string;
      teamId?: string | null;
    }): Promise<LadderEntryPaymentOutcome> => {
      if (!isStripeConfigured()) {
        return { status: "failed", message: PAYMENTS_UNAVAILABLE_MESSAGE };
      }
      setPaying(true);
      try {
        const functions = getFunctions();
        const created = (
          await httpsCallable(functions, "createLadderEntryPayment")({
            ladderId,
            ...(teamId ? { teamId } : {}),
          })
        ).data as CreateLadderEntryPaymentResult;
        if (created.alreadyPaid) return { status: "paid", entrantKey: created.entrantKey };
        if (!created.paymentIntentClientSecret) {
          return { status: "failed", message: PAYMENTS_UNAVAILABLE_MESSAGE };
        }

        const init = await initPaymentSheet({
          merchantDisplayName: STRIPE_MERCHANT_NAME,
          paymentIntentClientSecret: created.paymentIntentClientSecret,
          customerId: created.customerId,
          customerEphemeralKeySecret: created.customerEphemeralKeySecret,
          returnURL: STRIPE_RETURN_URL,
        });
        if (init.error) return { status: "failed", message: init.error.message };

        const presented = await presentPaymentSheet();
        if (presented.error) {
          return presented.error.code === "Canceled"
            ? { status: "cancelled" }
            : { status: "failed", message: presented.error.message };
        }

        const confirmed = (
          await httpsCallable(functions, "confirmLadderEntryPayment")({
            ladderId,
            entrantKey: created.entrantKey,
          })
        ).data as { status: string; reason?: LadderEntryFailureReason | null };
        if (confirmed.reason === LADDER_ENTRY_FAILURE_REASON.CARD_ALREADY_USED) {
          return { status: "failed", message: CARD_ALREADY_USED_MESSAGE };
        }
        return confirmed.status === LADDER_ENTRY_PAYMENT_STATUS.PAID
          ? { status: "paid", entrantKey: created.entrantKey }
          : { status: "processing", entrantKey: created.entrantKey };
      } catch (error) {
        return { status: "failed", message: errorMessage(error, "Payment failed. Please try again.") };
      } finally {
        setPaying(false);
      }
    },
    [initPaymentSheet, presentPaymentSheet],
  );

  /** Refunds an entry that holds no place: after leaving, or when the join failed. */
  const refundLadderEntry = useCallback(
    async ({ ladderId, entrantKey }: { ladderId: string; entrantKey: string }): Promise<boolean> => {
      try {
        await httpsCallable(getFunctions(), "refundLadderEntry")({ ladderId, entrantKey });
        return true;
      } catch (error) {
        console.error("Refunding ladder entry failed:", error);
        return false;
      }
    },
    [],
  );

  /** Doubles: the user's team entry on this ladder, or null when nobody has paid. */
  const getLadderTeamEntry = useCallback(
    async (ladderId: string): Promise<LadderTeamEntry | null> =>
      (await httpsCallable(getFunctions(), "getLadderTeamEntry")({ ladderId }))
        .data as LadderTeamEntry | null,
    [],
  );

  /**
   * Doubles, before the partner has paid: the user cancels their share, or
   * declines to pay theirs. Either way whoever paid is refunded in full.
   */
  const withdrawLadderTeamEntry = useCallback(
    async ({ ladderId, teamKey }: { ladderId: string; teamKey: string }): Promise<boolean> => {
      try {
        await httpsCallable(getFunctions(), "withdrawLadderTeamEntryPayment")({ ladderId, teamKey });
        return true;
      } catch (error) {
        console.error("Withdrawing team entry failed:", error);
        return false;
      }
    },
    [],
  );

  /** Doubles: reminds the partner to pay; false when they were reminded within the hour. */
  const remindLadderTeamPartner = useCallback(
    async ({ ladderId, teamKey }: { ladderId: string; teamKey: string }): Promise<LadderTeamReminder | null> => {
      try {
        return (await httpsCallable(getFunctions(), "remindLadderTeamPartnerToPay")({ ladderId, teamKey }))
          .data as LadderTeamReminder;
      } catch (error) {
        console.error("Reminding partner failed:", error);
        return null;
      }
    },
    [],
  );

  return {
    paying,
    payLadderEntry,
    refundLadderEntry,
    getLadderTeamEntry,
    withdrawLadderTeamEntry,
    remindLadderTeamPartner,
  };
};
