import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUTS_COLLECTION,
  LADDER_PRIZE_PAYOUT_STATUS,
} from "courtchamps-shared/types";
import type { LadderPrizePayout } from "courtchamps-shared/types";
import { TERMS_EFFECTIVE_DATE } from "courtchamps-shared";
import {
  PRO_LEVEL_CURRENCY,
  formatLadderPrizeClaimDeadline,
  formatLadderPrizeWon,
  getDueLadderPrizeClaimReminder,
  getLadderPrizeClaimDeadline,
  isLadderPrizeClaimExpired,
  toMinorUnits,
} from "courtchamps-shared/helpers";

import { notifyLadderPlayers } from "../helpers/notifyLadderPlayers";
import { readPaymentAccount } from "./paymentAccounts";
import { toStripeCurrency } from "./stripe";

type Db = admin.firestore.Firestore;
type DocRef = admin.firestore.DocumentReference;

const PAYING_STATUSES: string[] = [LADDER_PRIZE_PAYOUT_STATUS.PAID, LADDER_PRIZE_PAYOUT_STATUS.PART_PAID];

const roundCash = (amount: number): number => Math.round(amount * 100) / 100;

const toDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  const timestamp = value as { toDate?: () => Date };
  return typeof timestamp.toDate === "function" ? timestamp.toDate() : new Date(value as string);
};

const TERMS_EFFECTIVE_AT = new Date(`${TERMS_EFFECTIVE_DATE}T00:00:00Z`);

/**
 * When the claim window started: set the first time the cash waited for bank
 * details. Payouts from before the claim window existed start from the Terms
 * that introduced it, never earlier.
 */
export const getLadderPrizeCashDueSince = (
  payout: Pick<LadderPrizePayout, "cashDueSince" | "createdAt">,
): Date => {
  const recorded = toDate(payout.cashDueSince);
  if (recorded) return recorded;
  const created = toDate(payout.createdAt) ?? TERMS_EFFECTIVE_AT;
  return created.getTime() > TERMS_EFFECTIVE_AT.getTime() ? created : TERMS_EFFECTIVE_AT;
};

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
  if (!payout || payout.cashStatus === LADDER_PRIZE_CASH_STATUS.FORFEITED) return "nothing_due";
  const due = getLadderPrizeCashDue(payout);
  if (due <= 0) return "nothing_due";

  const account = await readPaymentAccount(db, payout.userId);
  if (!stripe || !account?.stripeAccountId || !account.payoutsEnabled) {
    if (!stripe) {
      console.error(`💸 Stripe is not configured; ${payout.payoutId} keeps ${due} ${payout.currencyType} due.`);
    }
    if (payout.cashStatus !== LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT) {
      const cashDueSince = toDate(payout.cashDueSince) ?? now;
      await payoutRef.update({
        cashStatus: LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT,
        cashDueSince,
        updatedAt: now,
      });
      await notifyLadderPlayers({
        userIds: [payout.userId],
        ladder: { ladderId: payout.ladderId },
        kind: `prize-bank-details-${payout.payoutId}`,
        key: "ladderPrizes.bankDetailsNeeded",
        vars: {
          prize: formatLadderPrizeWon({ cash: due, cp: 0 }, payout.currencyType) ?? "cash",
          deadline: formatLadderPrizeClaimDeadline(getLadderPrizeClaimDeadline(cashDueSince)),
        },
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
  /** When an unclaimed prize is forfeited (ms); null once bank details are in and only a transfer is pending. */
  claimDeadline: number | null;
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
    claimDeadline:
      payout.cashStatus === LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT
        ? getLadderPrizeClaimDeadline(getLadderPrizeCashDueSince(payout)).getTime()
        : null,
  }));
};

const ladderName = async (db: Db, ladderId: string): Promise<string> =>
  ((await db.collection("ladders").doc(ladderId).get()).data()?.name as string | undefined) ?? "your ladder";

export type LadderPrizeClaimResult = "none" | "reminded" | "forfeited";

/**
 * One prize still waiting for bank details: forfeits it once the claim window
 * has passed, otherwise sends the reminder now due, each at most once.
 */
export const settleLadderPrizeClaim = async ({
  db,
  payoutRef,
  now,
}: {
  db: Db;
  payoutRef: DocRef;
  now: Date;
}): Promise<LadderPrizeClaimResult> => {
  const payout = (await payoutRef.get()).data() as LadderPrizePayout | undefined;
  if (!payout || payout.cashStatus !== LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT) return "none";
  const due = getLadderPrizeCashDue(payout);
  if (due <= 0) return "none";
  const cashDueSince = getLadderPrizeCashDueSince(payout);
  const deadline = formatLadderPrizeClaimDeadline(getLadderPrizeClaimDeadline(cashDueSince));
  const prize = formatLadderPrizeWon({ cash: due, cp: 0 }, payout.currencyType) ?? "cash";

  if (isLadderPrizeClaimExpired(cashDueSince, now)) {
    await payoutRef.update({
      cashStatus: LADDER_PRIZE_CASH_STATUS.FORFEITED,
      cashDueSince,
      updatedAt: now,
    });
    await notifyLadderPlayers({
      userIds: [payout.userId],
      ladder: { ladderId: payout.ladderId },
      kind: `prize-claim-forfeited-${payout.payoutId}`,
      key: "ladderPrizes.claimForfeited",
      vars: { prize, ladder: await ladderName(db, payout.ladderId), deadline },
      tab: "Summary",
    });
    return "forfeited";
  }

  const reminder = getDueLadderPrizeClaimReminder({
    cashDueSince,
    remindersSent: payout.claimRemindersSent ?? [],
    now,
  });
  if (reminder === null) return "none";
  await payoutRef.update({
    cashDueSince,
    claimRemindersSent: admin.firestore.FieldValue.arrayUnion(reminder),
    updatedAt: now,
  });
  await notifyLadderPlayers({
    userIds: [payout.userId],
    ladder: { ladderId: payout.ladderId },
    kind: `prize-claim-reminder-${reminder}-${payout.payoutId}`,
    key: "ladderPrizes.claimReminder",
    vars: { prize, deadline },
    tab: "Summary",
    data: { action: LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION },
  });
  return "reminded";
};

/** Every prize waiting for bank details: reminders as the deadline nears, forfeit after it. */
export const settleLadderPrizeClaims = async ({ db, now }: { db: Db; now: Date }) => {
  const awaiting = await db
    .collectionGroup(LADDER_PRIZE_PAYOUTS_COLLECTION)
    .where("cashStatus", "==", LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT)
    .get();
  const counts = { reminded: 0, forfeited: 0 };
  for (const doc of awaiting.docs) {
    const result = await settleLadderPrizeClaim({ db, payoutRef: doc.ref, now });
    if (result !== "none") counts[result] += 1;
  }
  return counts;
};
