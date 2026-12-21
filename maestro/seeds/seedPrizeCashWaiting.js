import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUTS_COLLECTION,
  LADDER_PRIZE_PAYOUT_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  notificationSchema,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import { formatLadderPrizeWon, getLadderPlacePrize, LADDER_MIN_PLAYOFF_SIZE } from "@shared/helpers";
import { MAESTRO_PO_COURT_IDS, maestroPlayoffPayoutStructure } from "./seedLadderPlayoffs";

export const MAESTRO_PRIZE_CASH_LADDER_ID = "maestro-prize-cash-ladder";
export const MAESTRO_PRIZE_CASH_LADDER_NAME = "Maestro Prize Cash Ladder";
const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRY_FEE = 20;
const SIZE = LADDER_MIN_PLAYOFF_SIZE;
const PLACE = 1;
const TIE_ID = "final";
const NO_PRIZE = { cash: 0, cp: 0 };

const payoutId = (userId) => `${TIE_ID}-${userId}`;
const notificationId = (userId) => `prize-bank-details-${payoutId(userId)}`;

/**
 * A paid ladder that finished yesterday, won by the test user, paid as completeAndPayLadder pays
 * a champion with no bank account: the cash waits on the payout
 * (cashStatus awaitingAccount) and sendLadderPrizeCash's notification asks
 * them to add their bank details.
 */
export const seedPrizeCashWaiting = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("seedPrizeCashWaiting: testUser with a userId is required");
  }
  const prize = getLadderPlacePrize(
    { entryFee: ENTRY_FEE, participantCount: SIZE, maxPlayers: SIZE, payoutStructure: maestroPlayoffPayoutStructure(ENTRY_FEE) },
    PLACE,
  );
  const now = new Date();
  const finishedAt = new Date(now.getTime() - DAY_MS);
  const id = payoutId(testUser.userId);
  await setDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID), {
    ladderId: MAESTRO_PRIZE_CASH_LADDER_ID,
    name: MAESTRO_PRIZE_CASH_LADDER_NAME,
    description: "Seeded by maestro/seeds/seedPrizeCashWaiting.js. Safe to ignore.",
    image: "",
    region: "Test",
    countryCode: "GB",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: "Mixed",
    courtIds: MAESTRO_PO_COURT_IDS,
    status: LADDER_STATUS.COMPLETED,
    registrationOpensAt: new Date(now.getTime() - 120 * DAY_MS),
    registrationClosesAt: new Date(now.getTime() - 60 * DAY_MS),
    seasonStartsAt: new Date(now.getTime() - 90 * DAY_MS),
    seasonStartedAt: new Date(now.getTime() - 90 * DAY_MS),
    playoffStartsAt: new Date(now.getTime() - 30 * DAY_MS),
    entryFee: ENTRY_FEE,
    payoutStructure: maestroPlayoffPayoutStructure(ENTRY_FEE),
    currencyType: "GBP",
    minRank: 0,
    maxPlayers: SIZE,
    participantCount: SIZE,
    prizesDistributed: true,
    createdBy: testUser.userId,
    createdAt: now,
    updatedBy: testUser.userId,
    updatedAt: finishedAt,
  });
  await setDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID, LADDER_PRIZE_PAYOUTS_COLLECTION, id), {
    payoutId: id,
    ladderId: MAESTRO_PRIZE_CASH_LADDER_ID,
    userId: testUser.userId,
    sidePlayerIds: [testUser.userId],
    tieId: TIE_ID,
    place: PLACE,
    voided: false,
    currencyType: "GBP",
    placePrize: prize,
    potShare: NO_PRIZE,
    prize,
    paid: prize,
    status: LADDER_PRIZE_PAYOUT_STATUS.PAID,
    cashStatus: LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT,
    cashSent: 0,
    reason: null,
    review: null,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  });
  const prizeText = formatLadderPrizeWon({ cash: prize.cash, cp: 0 }, "GBP");
  await setDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)), {
    ...notificationSchema,
    createdAt: finishedAt,
    recipientId: testUser.userId,
    senderId: "system",
    ...renderDefaultNotification("ladderPrizes.bankDetailsNeeded", { prize: prizeText }),
    type: notificationTypes.INFORMATION.LADDER.TYPE,
    data: {
      ladderId: MAESTRO_PRIZE_CASH_LADDER_ID,
      tab: "Summary",
      action: LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
    },
  });
  return { payoutId: id, cash: prize.cash, prize: prizeText };
};

export const deletePrizeCashWaiting = async ({ testUser }) => {
  if (!testUser?.userId) return null;
  await deleteDoc(doc(db, "users", testUser.userId, "notifications", notificationId(testUser.userId)));
  await deleteDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID, LADDER_PRIZE_PAYOUTS_COLLECTION, payoutId(testUser.userId)));
  await deleteDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID));
  return { ladderId: MAESTRO_PRIZE_CASH_LADDER_ID };
};
