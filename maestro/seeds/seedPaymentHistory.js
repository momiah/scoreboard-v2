import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  getLadderEntrantKey,
  getLadderEntryShare,
} from "@shared";
import {
  JOIN_VARIANT,
  MAESTRO_JOIN_DOUBLES_LADDER_ID,
  MAESTRO_JOIN_SINGLES_LADDER_ID,
  seedLadderJoinFlowDoubles,
  seedLadderJoinFlowSingles,
} from "./seedLadderJoinFlow";

const HOUR_MS = 60 * 60 * 1000;

const paymentDoc = async ({ ladderId, payerId, playerIds, teamKey = null, teamId = null, paidAt }) => {
  const ladder = (await getDoc(doc(db, "ladders", ladderId))).data();
  const { entryFee, platformFee, total } = getLadderEntryShare({
    entryFee: ladder.entryFee,
    playerIds,
    userId: payerId,
  });
  return {
    entrantKey: getLadderEntrantKey({ userId: payerId, teamKey }),
    ladderId,
    payerId,
    playerIds,
    teamKey,
    teamId,
    entryFee,
    platformFee,
    total,
    currencyType: ladder.currencyType,
    status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
    paymentIntentId: `pi_maestro_history_${ladderId}`,
    refundedAmount: null,
    refundReason: null,
    createdAt: paidAt,
    updatedAt: paidAt,
    paidAt,
    joinedAt: null,
    refundedAt: null,
    partnerRemindedAt: null,
  };
};

/**
 * The user's Payment History: the Maestro Join Singles entry fee paid an hour
 * ago, and their share of a Maestro Join Doubles team entry paid two hours ago
 * and refunded after they cancelled it. Written as confirmLadderEntryPayment
 * and withdrawLadderTeamEntry would.
 */
export const seedPaymentHistory = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("seedPaymentHistory: testUser with a userId is required");
  }
  await seedLadderJoinFlowSingles({ testUser, variant: JOIN_VARIANT.PAID });
  const { activeTeam } = await seedLadderJoinFlowDoubles({ testUser, variant: JOIN_VARIANT.PAID });
  const now = Date.now();

  const singles = await paymentDoc({
    ladderId: MAESTRO_JOIN_SINGLES_LADDER_ID,
    payerId: testUser.userId,
    playerIds: [testUser.userId],
    paidAt: new Date(now - HOUR_MS),
  });
  const share = await paymentDoc({
    ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
    payerId: testUser.userId,
    playerIds: activeTeam.playerIds,
    teamKey: activeTeam.teamKey,
    teamId: activeTeam.teamId,
    paidAt: new Date(now - 2 * HOUR_MS),
  });
  const refundedAt = new Date(now - 90 * 60 * 1000);
  const refunded = {
    ...share,
    status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED,
    refundedAmount: share.total,
    refundReason: LADDER_ENTRY_REFUND_REASON.ENTRY_CANCELLED,
    refundedAt,
    updatedAt: refundedAt,
  };
  await Promise.all([
    setDoc(doc(db, "ladders", MAESTRO_JOIN_SINGLES_LADDER_ID, LADDER_ENTRY_PAYMENTS_COLLECTION, testUser.userId), singles),
    setDoc(doc(db, "ladders", MAESTRO_JOIN_DOUBLES_LADDER_ID, LADDER_ENTRY_PAYMENTS_COLLECTION, testUser.userId), refunded),
  ]);
  return {
    expected: {
      paidItemId: `${MAESTRO_JOIN_SINGLES_LADDER_ID}-${testUser.userId}`,
      refundedItemId: `${MAESTRO_JOIN_DOUBLES_LADDER_ID}-${testUser.userId}`,
      paidTotal: singles.total,
      refundedTotal: refunded.total,
    },
  };
};

export const deletePaymentHistory = async ({ testUser }) => {
  if (!testUser?.userId) return null;
  await Promise.all(
    [MAESTRO_JOIN_SINGLES_LADDER_ID, MAESTRO_JOIN_DOUBLES_LADDER_ID].map((ladderId) =>
      deleteDoc(doc(db, "ladders", ladderId, LADDER_ENTRY_PAYMENTS_COLLECTION, testUser.userId)),
    ),
  );
  return { deleted: 2 };
};
