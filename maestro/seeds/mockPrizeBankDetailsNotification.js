import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  notificationSchema,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import { formatLadderPrizeClaimDeadline, getLadderPrizeClaimDeadline } from "@shared/helpers";
import { MAESTRO_JOIN_DOUBLES_LADDER_ID } from "./seedLadderJoinFlow";

const notificationId = (userId) => `maestro-prize-bank-details-${userId}`;

/**
 * The notification sendLadderPrizeCash sends when a winner has no bank
 * account yet: the catalogue wording, action and tab, on a Maestro ladder so
 * maestro-cleanup-ladder-test-data deletes it.
 */
export const mockPrizeBankDetailsNotification = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("mockPrizeBankDetailsNotification: testUser with a userId is required");
  }
  await setDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)), {
    ...notificationSchema,
    createdAt: new Date(),
    recipientId: testUser.userId,
    senderId: "system",
    ...renderDefaultNotification("ladderPrizes.bankDetailsNeeded", {
      prize: "£40",
      deadline: formatLadderPrizeClaimDeadline(getLadderPrizeClaimDeadline(new Date())),
    }),
    type: notificationTypes.INFORMATION.LADDER.TYPE,
    data: {
      ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
      tab: "Summary",
      action: LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
    },
  });
  return { notificationId: notificationId(testUser.userId) };
};

export const deletePrizeBankDetailsNotification = async ({ testUser }) => {
  if (!testUser?.userId) return null;
  await deleteDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)));
  return { notificationId: notificationId(testUser.userId) };
};
