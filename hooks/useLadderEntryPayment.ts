import { useCallback, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { useStripe } from "@stripe/stripe-react-native";

import { LADDER_ENTRY_PAYMENT_STATUS } from "@shared/types";
import {
  STRIPE_MERCHANT_NAME,
  STRIPE_RETURN_URL,
  isStripeConfigured,
} from "../services/stripe";

export const PAYMENTS_UNAVAILABLE_MESSAGE = "Payments aren't available yet. Please try again later.";

interface CreateLadderEntryPaymentResult {
  alreadyPaid: boolean;
  entrantKey: string;
  paymentIntentClientSecret?: string;
  customerId?: string;
  customerEphemeralKeySecret?: string;
  total: number;
  currencyType: string;
}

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
        ).data as { status: string };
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

  return { paying, payLadderEntry, refundLadderEntry };
};
