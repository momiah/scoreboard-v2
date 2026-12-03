import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_TEAM_ENTRY_STATUS,
  LADDER_TYPE,
} from "courtchamps-shared/types";
import type { Ladder, LadderEntryPayment } from "courtchamps-shared/types";
import { formatCurrency, getLadderRegistrationBlock, getLadderTeamEntryStatus } from "courtchamps-shared/helpers";

import { notifyLadderPlayers } from "../helpers/notifyLadderPlayers";
import {
  entrantRef,
  readEntrantPayments,
  refundLadderEntryPayment,
  toDateMs,
  UNJOINED_ENTRY_REFUND_MINUTES,
} from "./ladderEntryPayments";

type Db = admin.firestore.Firestore;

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
        payerId: payment.id,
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
 * Refunds in full any entry that never took its place: UNJOINED_ENTRY_REFUND_MINUTES
 * after its last share was paid (the join failed, or the ladder filled first).
 * A doubles share whose partner hasn't paid waits while the partner still can,
 * and is refunded once registration closes or the ladder fills.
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
    const payment = (await doc.ref.get()).data() as LadderEntryPayment | undefined;
    if (payment?.status !== LADDER_ENTRY_PAYMENT_STATUS.PAID || payment.joinedAt) continue;
    const ladder = (await db.collection("ladders").doc(payment.ladderId).get()).data() as Ladder | undefined;
    const doubles = ladder?.ladderType === LADDER_TYPE.DOUBLES;
    if ((await entrantRef(db, payment.ladderId, payment.entrantKey, doubles).get()).exists) {
      await doc.ref.update({ joinedAt: now, updatedAt: now });
      continue;
    }
    let unjoinedShares = [payment];
    if (doubles && payment.teamKey) {
      const shares = await readEntrantPayments(db, payment.ladderId, payment.entrantKey);
      const team = getLadderTeamEntryStatus({ teamKey: payment.teamKey, playerIds: payment.playerIds, payments: shares });
      if (team.status === LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER) {
        if (ladder && !getLadderRegistrationBlock(ladder, now.getTime())) continue;
        const amount = await refundLadderEntryPayment({
          db,
          stripe,
          ladderId: payment.ladderId,
          payerId: payment.payerId,
          reason: LADDER_ENTRY_REFUND_REASON.PARTNER_DID_NOT_PAY,
          now,
        });
        await notifyLadderPlayers({
          userIds: [payment.payerId],
          ladder: { ladderId: payment.ladderId },
          kind: `team-entry-expired-${payment.paymentIntentId}`,
          title: "Your partner didn't pay",
          message: `Your partner didn't pay their share before ${ladder?.name ?? "the ladder"} closed to new teams, so your ${formatCurrency(amount, payment.currencyType)} has been refunded.`,
          tab: "Summary",
        });
        refunded += 1;
        continue;
      }
      unjoinedShares = shares.filter((share) => share.status === LADDER_ENTRY_PAYMENT_STATUS.PAID);
    }
    const lastPaidMs = Math.max(...unjoinedShares.map((share) => toDateMs(share.paidAt) ?? now.getTime()));
    if (lastPaidMs > cutoff) continue;
    for (const share of unjoinedShares) {
      await refundLadderEntryPayment({
        db,
        stripe,
        ladderId: share.ladderId,
        payerId: share.payerId,
        reason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED,
        now,
      });
      refunded += 1;
    }
  }
  return refunded;
};
