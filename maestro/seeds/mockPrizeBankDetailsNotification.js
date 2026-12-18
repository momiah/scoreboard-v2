import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
  normalizeTeamKey,
  notificationSchema,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import {
  MAESTRO_JOIN_DOUBLES_LADDER_ID,
  MAESTRO_JOIN_DOUBLES_LADDER_NAME,
  MAESTRO_JOIN_PARTNER_A_ID,
} from "./seedLadderJoinFlow";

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
    ...renderDefaultNotification("ladderPrizes.bankDetailsNeeded", { prize: "£40" }),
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

const teamEntryNotificationId = (userId) => `maestro-team-entry-${userId}`;

/**
 * The pay-your-share notification a doubles partner gets once the other
 * player has paid (notifyTeamEntryPartner), in the catalogue wording. No
 * payment is seeded (only Cloud Functions can write one), so the Team Entry
 * screen it opens shows that nobody has paid.
 */
export const mockTeamEntryNotification = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("mockTeamEntryNotification: testUser with a userId is required");
  }
  await setDoc(
    doc(db, "users", testUser.userId, "notifications", teamEntryNotificationId(testUser.userId)),
    {
      ...notificationSchema,
      createdAt: new Date(),
      recipientId: testUser.userId,
      senderId: "system",
      ...renderDefaultNotification("ladderEntry.partnerPaid", {
        partner: "Maestro PartnerA",
        ladder: MAESTRO_JOIN_DOUBLES_LADDER_NAME,
      }),
      type: notificationTypes.INFORMATION.LADDER.TYPE,
      data: {
        ladderId: MAESTRO_JOIN_DOUBLES_LADDER_ID,
        tab: "Summary",
        action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
        teamKey: normalizeTeamKey([MAESTRO_JOIN_PARTNER_A_ID, testUser.userId]),
      },
    },
  );
  return { notificationId: teamEntryNotificationId(testUser.userId) };
};

export const deleteTeamEntryNotification = async ({ testUser }) => {
  if (!testUser?.userId) return null;
  await deleteDoc(
    doc(db, "users", testUser.userId, "notifications", teamEntryNotificationId(testUser.userId)),
  );
  return { notificationId: teamEntryNotificationId(testUser.userId) };
};
