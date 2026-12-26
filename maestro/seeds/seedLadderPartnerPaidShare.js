import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
  getLadderEntrantKey,
  getLadderEntryShare,
  notificationSchema,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import {
  JOIN_VARIANT,
  MAESTRO_JOIN_DOUBLES_LADDER_ID,
  partnerA,
  seedLadderJoinFlowDoubles,
} from "./seedLadderJoinFlow";

/**
 * Not a real Stripe charge: only Cloud Functions take payments, so declining
 * or cancelling this share fails at the refund. Paying the user's own share
 * goes through Stripe as normal.
 */
export const MAESTRO_PARTNER_PAID_INTENT_ID = "pi_maestro_partner_paid_share";

const notificationId = (userId) =>
  `team-entry-${MAESTRO_PARTNER_PAID_INTENT_ID}-${MAESTRO_JOIN_DOUBLES_LADDER_ID}-${userId}`;

/**
 * Paid doubles, the partner's side done: Maestro Join Doubles (paid) with the
 * user's team "Maestro Join Aces", Maestro PartnerA's share paid, and the
 * pay-your-share notification notifyPartnersToPay sends, so the user owes
 * their share. Matches what confirmLadderEntryPayment writes.
 */
export const seedLadderPartnerPaidShare = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("seedLadderPartnerPaidShare: testUser with a userId is required");
  }
  const { activeTeam } = await seedLadderJoinFlowDoubles({ testUser, variant: JOIN_VARIANT.PAID });
  const ladder = (await getDoc(doc(db, "ladders", MAESTRO_JOIN_DOUBLES_LADDER_ID))).data();
  const playerIds = activeTeam.playerIds;
  const { entryFee, platformFee, total } = getLadderEntryShare({
    entryFee: ladder.entryFee,
    playerIds,
    userId: partnerA.userId,
  });
  const paidAt = new Date();
  await setDoc(
    doc(db, "ladders", MAESTRO_JOIN_DOUBLES_LADDER_ID, LADDER_ENTRY_PAYMENTS_COLLECTION, partnerA.userId),
    {
      entrantKey: getLadderEntrantKey({ userId: partnerA.userId, teamKey: activeTeam.teamKey }),
      ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
      payerId: partnerA.userId,
      playerIds,
      teamKey: activeTeam.teamKey,
      teamId: activeTeam.teamId,
      entryFee,
      platformFee,
      total,
      currencyType: ladder.currencyType,
      status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
      paymentIntentId: MAESTRO_PARTNER_PAID_INTENT_ID,
      refundedAmount: null,
      refundReason: null,
      createdAt: paidAt,
      updatedAt: paidAt,
      paidAt,
      joinedAt: null,
      refundedAt: null,
      partnerRemindedAt: null,
    },
  );
  await setDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)), {
    ...notificationSchema,
    createdAt: paidAt,
    recipientId: testUser.userId,
    senderId: "system",
    ...renderDefaultNotification("ladderEntry.partnerPaid", {
      partner: partnerA.firstName,
      ladder: ladder.name,
    }),
    type: notificationTypes.INFORMATION.LADDER.TYPE,
    data: {
      ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
      tab: "Summary",
      action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
      teamKey: activeTeam.teamKey,
      teamId: activeTeam.teamId,
    },
  });
  return {
    ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
    teamKey: activeTeam.teamKey,
    notificationId: notificationId(testUser.userId),
    expected: { partnerShare: total },
  };
};

export const deleteLadderPartnerPaidShare = async ({ testUser }) => {
  await deleteDoc(
    doc(db, "ladders", MAESTRO_JOIN_DOUBLES_LADDER_ID, LADDER_ENTRY_PAYMENTS_COLLECTION, partnerA.userId),
  );
  if (testUser?.userId) {
    await deleteDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)));
  }
  return { ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID };
};
