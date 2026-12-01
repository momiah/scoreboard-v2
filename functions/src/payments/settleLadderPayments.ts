import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_TYPE,
} from "courtchamps-shared/types";
import type { Ladder, LadderEntryPayment } from "courtchamps-shared/types";

import { entrantRef, refundLadderEntryPayment, UNJOINED_ENTRY_REFUND_MINUTES } from "./ladderEntryPayments";

type Db = admin.firestore.Firestore;

const toMs = (value: unknown): number | null => {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return null;
};

/** Refunds every paid entry, in full, of each ladder the platform cancelled. */
export const refundCancelledLadderEntries = async ({
  db,
  stripe,
  now,
}: {
  db: Db;
  stripe: Stripe;
  now: Date;
}): Promise<number> => {
  const ladders = await db.collection("ladders").where("entryRefundsDue", "==", true).get();
  let refunded = 0;
  for (const ladderDoc of ladders.docs) {
    const paid = await ladderDoc.ref
      .collection(LADDER_ENTRY_PAYMENTS_COLLECTION)
      .where("status", "==", LADDER_ENTRY_PAYMENT_STATUS.PAID)
      .get();
    for (const payment of paid.docs) {
      await refundLadderEntryPayment({
        db,
        stripe,
        ladderId: ladderDoc.id,
        entrantKey: payment.id,
        reason: LADDER_ENTRY_REFUND_REASON.LADDER_CANCELLED,
        now,
      });
      refunded += 1;
    }
    await ladderDoc.ref.update({ entryRefundsDue: false, entryRefundsSettledAt: now });
  }
  return refunded;
};

/**
 * Refunds in full any entry paid more than UNJOINED_ENTRY_REFUND_MINUTES ago
 * that never took its place (the join failed, or the ladder filled first).
 */
export const refundUnjoinedLadderEntries = async ({
  db,
  stripe,
  now,
}: {
  db: Db;
  stripe: Stripe;
  now: Date;
}): Promise<number> => {
  const cutoff = now.getTime() - UNJOINED_ENTRY_REFUND_MINUTES * 60 * 1000;
  const unjoined = await db
    .collectionGroup(LADDER_ENTRY_PAYMENTS_COLLECTION)
    .where("status", "==", LADDER_ENTRY_PAYMENT_STATUS.PAID)
    .where("joinedAt", "==", null)
    .get();
  let refunded = 0;
  for (const doc of unjoined.docs) {
    const payment = doc.data() as LadderEntryPayment;
    if ((toMs(payment.paidAt) ?? now.getTime()) > cutoff) continue;
    const ladder = (await db.collection("ladders").doc(payment.ladderId).get()).data() as Ladder | undefined;
    const doubles = ladder?.ladderType === LADDER_TYPE.DOUBLES;
    if ((await entrantRef(db, payment.ladderId, payment.entrantKey, doubles).get()).exists) {
      await doc.ref.update({ joinedAt: now, updatedAt: now });
      continue;
    }
    await refundLadderEntryPayment({
      db,
      stripe,
      ladderId: payment.ladderId,
      entrantKey: payment.entrantKey,
      reason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED,
      now,
    });
    refunded += 1;
  }
  return refunded;
};
