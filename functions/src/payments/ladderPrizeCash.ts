import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUTS_COLLECTION,
  LADDER_PRIZE_PAYOUT_STATUS,
} from "courtchamps-shared/types";
import type { LadderPrizePayout } from "courtchamps-shared/types";
import { PRO_LEVEL_CURRENCY, formatLadderPrizeWon, toMinorUnits } from "courtchamps-shared/helpers";

import { notifyLadderPlayers } from "../helpers/notifyLadderPlayers";
import { readPaymentAccount } from "./paymentAccounts";
import { toStripeCurrency } from "./stripe";

type Db = admin.firestore.Firestore;
type DocRef = admin.firestore.DocumentReference;

const PAYING_STATUSES: string[] = [LADDER_PRIZE_PAYOUT_STATUS.PAID, LADDER_PRIZE_PAYOUT_STATUS.PART_PAID];

const roundCash = (amount: number): number => Math.round(amount * 100) / 100;

/** Cash credited to the player that has not reached their bank yet. */
export const getLadderPrizeCashDue = (
  payout: Pick<LadderPrizePayout, "status" | "paid" | "cashSent">,
): number =>
  PAYING_STATUSES.includes(payout.status)
    ? Math.max(0, roundCash((payout.paid?.cash ?? 0) - (payout.cashSent ?? 0)))
    : 0;

export type LadderPrizeCashResult = "nothing_due" | "sent" | "awaiting_account" | "failed";

const findEarlierTransfer = async ({
  stripe,
  ladderId,
  destination,
  payoutId,
  cashSentBefore,
}: {
  stripe: Stripe;
  ladderId: string;
  destination: string;
  payoutId: string;
  cashSentBefore: number;
}): Promise<Stripe.Transfer | null> => {
  const transfers = await stripe.transfers.list({ destination, transfer_group: ladderId, limit: 100 });
  return (
    transfers.data.find(
      (transfer) =>
        transfer.metadata?.payoutId === payoutId &&
        transfer.metadata?.cashSentBefore === String(cashSentBefore),
    ) ?? null
  );
};

/**
 * Sends a ladder prize's cash to the player's connected account. Each step is
 * keyed on the payout and the cash already sent, so a retry never pays twice;
 * `cashWon` (PROLevel) grows in the same write that records the transfer.
 */
export const sendLadderPrizeCash = async ({
  db,
  stripe,
  payoutRef,
  now,
}: {
  db: Db;
  stripe: Stripe | null;
  payoutRef: DocRef;
  now: Date;
}): Promise<LadderPrizeCashResult> => {
  const payout = (await payoutRef.get()).data() as LadderPrizePayout | undefined;
  if (!payout) return "nothing_due";
  const due = getLadderPrizeCashDue(payout);
  if (due <= 0) return "nothing_due";

  const account = await readPaymentAccount(db, payout.userId);
  if (!stripe || !account?.stripeAccountId || !account.payoutsEnabled) {
    if (!stripe) {
      console.error(`💸 Stripe is not configured; ${payout.payoutId} keeps ${due} ${payout.currencyType} due.`);
    }
    if (payout.cashStatus !== LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT) {
      await payoutRef.update({ cashStatus: LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT, updatedAt: now });
      await notifyLadderPlayers({
        userIds: [payout.userId],
        ladder: { ladderId: payout.ladderId },
        kind: `prize-bank-details-${payout.payoutId}`,
        key: "ladderPrizes.bankDetailsNeeded",
        vars: { prize: formatLadderPrizeWon({ cash: due, cp: 0 }, payout.currencyType) ?? "cash" },
        tab: "Summary",
        data: { action: LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION },
      });
    }
    return "awaiting_account";
  }

  const cashSentBefore = payout.cashSent ?? 0;
  try {
    const transfer =
      (await findEarlierTransfer({
        stripe,
        ladderId: payout.ladderId,
        destination: account.stripeAccountId,
        payoutId: payout.payoutId,
        cashSentBefore,
      })) ??
      (await stripe.transfers.create(
        {
          amount: toMinorUnits(due),
          currency: toStripeCurrency(payout.currencyType),
          destination: account.stripeAccountId,
          transfer_group: payout.ladderId,
          metadata: {
            ladderId: payout.ladderId,
            payoutId: payout.payoutId,
            userId: payout.userId,
            cashSentBefore: String(cashSentBefore),
          },
        },
        { idempotencyKey: `prize-${payout.ladderId}-${payout.payoutId}-${toMinorUnits(cashSentBefore)}` },
      ));

    await db.runTransaction(async (transaction) => {
      const fresh = (await transaction.get(payoutRef)).data() as LadderPrizePayout | undefined;
      if (!fresh || (fresh.cashSent ?? 0) !== cashSentBefore) return;
      transaction.update(payoutRef, {
        cashSent: roundCash(cashSentBefore + due),
        transferIds: admin.firestore.FieldValue.arrayUnion(transfer.id),
        cashStatus: LADDER_PRIZE_CASH_STATUS.SENT,
        updatedAt: now,
      });
      if ((payout.currencyType || "").toUpperCase() === PRO_LEVEL_CURRENCY) {
        transaction.update(db.collection("users").doc(payout.userId), {
          "profileDetail.cashWon": admin.firestore.FieldValue.increment(due),
        });
      } else {
        console.warn(`💸 ${payout.payoutId} paid in ${payout.currencyType}; cashWon is kept in ${PRO_LEVEL_CURRENCY} only.`);
      }
    });
    return "sent";
  } catch (error) {
    console.error(`💸 Prize transfer failed for ${payout.payoutId}:`, error);
    await payoutRef.update({ cashStatus: LADDER_PRIZE_CASH_STATUS.FAILED, updatedAt: now });
    return "failed";
  }
};

export const ladderPrizePayoutRef = (db: Db, ladderId: string, payoutId: string) =>
  db.collection("ladders").doc(ladderId).collection(LADDER_PRIZE_PAYOUTS_COLLECTION).doc(payoutId);

/** Pays every prize that was waiting for this player's bank details. */
export const sendAwaitingLadderPrizeCash = async ({
  db,
  stripe,
  userId,
  now,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  now: Date;
}): Promise<number> => {
  const awaiting = await db
    .collectionGroup(LADDER_PRIZE_PAYOUTS_COLLECTION)
    .where("userId", "==", userId)
    .where("cashStatus", "==", LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT)
    .get();
  let sent = 0;
  for (const doc of awaiting.docs) {
    if ((await sendLadderPrizeCash({ db, stripe, payoutRef: doc.ref, now })) === "sent") sent += 1;
  }
  return sent;
};

export interface LadderPrizeCashWaiting {
  payoutId: string;
  ladderId: string;
  ladderName: string;
  cash: number;
  currencyType: string;
  cashStatus: string;
}

/** Prize cash the player has won that has not reached their bank yet. */
export const readLadderPrizeCashWaiting = async ({
  db,
  userId,
}: {
  db: Db;
  userId: string;
}): Promise<LadderPrizeCashWaiting[]> => {
  const snapshot = await db
    .collectionGroup(LADDER_PRIZE_PAYOUTS_COLLECTION)
    .where("userId", "==", userId)
    .where("cashStatus", "in", [LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT, LADDER_PRIZE_CASH_STATUS.FAILED])
    .get();
  const due = snapshot.docs
    .map((doc) => doc.data() as LadderPrizePayout)
    .map((payout) => ({ payout, cash: getLadderPrizeCashDue(payout) }))
    .filter(({ cash }) => cash > 0);
  if (!due.length) return [];
  const ladderIds = [...new Set(due.map(({ payout }) => payout.ladderId))];
  const ladders = await db.getAll(...ladderIds.map((id) => db.collection("ladders").doc(id)));
  const names = new Map(ladders.map((ladder) => [ladder.id, (ladder.data()?.name as string | undefined) ?? "Ladder"]));
  return due.map(({ payout, cash }) => ({
    payoutId: payout.payoutId,
    ladderId: payout.ladderId,
    ladderName: names.get(payout.ladderId) ?? "Ladder",
    cash,
    currencyType: payout.currencyType,
    cashStatus: payout.cashStatus ?? LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT,
  }));
};
