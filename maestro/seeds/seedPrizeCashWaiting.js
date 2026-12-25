import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "../../services/firebase.config";
import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUTS_COLLECTION,
  LADDER_PRIZE_PAYOUT_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  buildLadderParticipant,
  notificationSchema,
  notificationTypes,
  renderDefaultNotification,
} from "@shared";
import {
  LADDER_MIN_PLAYOFF_SIZE,
  LADDER_PRIZE_CLAIM_REMINDER_DAYS_LEFT,
  formatLadderPrizeClaimDeadline,
  formatLadderPrizeWon,
  getLadderPlacePrize,
  getLadderPrizeClaimDeadline,
} from "@shared/helpers";
import { deleteFixtureUsers, writeFixtureUser } from "../fixtures/fixtureUsers";
import { MAESTRO_PO_COURT_IDS, maestroPlayoffPayoutStructure } from "./seedLadderPlayoffs";
import { baselineProfileDetail } from "./seedRejectGameFlow";

export const MAESTRO_PRIZE_CASH_LADDER_ID = "maestro-prize-cash-ladder";
export const MAESTRO_PRIZE_CASH_LADDER_NAME = "Maestro Prize Cash Ladder";
const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRY_FEE = 20;
const SIZE = LADDER_MIN_PLAYOFF_SIZE;
const PLACE = 1;
const TIE_ID = "final";
const NO_PRIZE = { cash: 0, cp: 0 };
const PRIZE_WINNER_COUNT = 4;

export const MAESTRO_PRIZE_CASH_FIXTURE_USERS = Array.from({ length: PRIZE_WINNER_COUNT - 1 }, (_, i) => {
  const place = i + 2;
  return {
    userId: `maestro-prize-cash-player-${place}`,
    firstName: `Place${place}`,
    lastName: "Seed",
    username: `prize_cash_${place}`,
    profileDetail: baselineProfileDetail(500),
  };
});
const MAESTRO_PRIZE_CASH_FIXTURE_USER_IDS = MAESTRO_PRIZE_CASH_FIXTURE_USERS.map((user) => user.userId);

const standing = (rank, seasonStartsAt) => {
  const numberOfWins = 18 - rank * 2;
  const numberOfLosses = 4 + rank;
  return {
    competitionXP: 2400 - rank * 150,
    numberOfWins,
    numberOfLosses,
    numberOfGamesPlayed: numberOfWins + numberOfLosses,
    totalPointDifference: 160 - rank * 35,
    joinedAt: new Date(seasonStartsAt.getTime() - (10 - rank) * DAY_MS),
  };
};

const payoutId = (userId) => `${TIE_ID}-${userId}`;
const notificationIds = (userId) => [
  `prize-bank-details-${payoutId(userId)}-${MAESTRO_PRIZE_CASH_LADDER_ID}-${userId}`,
  ...LADDER_PRIZE_CLAIM_REMINDER_DAYS_LEFT.map(
    (days) => `prize-claim-reminder-${days}-${payoutId(userId)}-${MAESTRO_PRIZE_CASH_LADDER_ID}-${userId}`,
  ),
];

/** FINISHED: won yesterday, first notification only. REMINDER: a week before the claim deadline, as the reminder sweep leaves it. */
export const PRIZE_CASH_VARIANT = { FINISHED: "finished", REMINDER: "reminder" };
const REMINDER_DAYS_LEFT = 7;

/**
 * A paid ladder that finished yesterday, won by the test user, paid as completeAndPayLadder pays
 * a champion with no bank account: the cash waits on the payout
 * (cashStatus awaitingAccount) and sendLadderPrizeCash's notification asks
 * them to add their bank details.
 */
export const seedPrizeCashWaiting = async ({ testUser, variant = PRIZE_CASH_VARIANT.FINISHED }) => {
  if (!testUser?.userId) {
    throw new Error("seedPrizeCashWaiting: testUser with a userId is required");
  }
  const prize = getLadderPlacePrize(
    { entryFee: ENTRY_FEE, participantCount: SIZE, maxPlayers: SIZE, payoutStructure: maestroPlayoffPayoutStructure(ENTRY_FEE) },
    PLACE,
  );
  const now = new Date();
  const reminder = variant === PRIZE_CASH_VARIANT.REMINDER;
  const sixMonthsBack = getLadderPrizeClaimDeadline(now).getTime() - now.getTime();
  const finishedAt = reminder
    ? new Date(now.getTime() - sixMonthsBack + REMINDER_DAYS_LEFT * DAY_MS)
    : new Date(now.getTime() - DAY_MS);
  const deadline = formatLadderPrizeClaimDeadline(getLadderPrizeClaimDeadline(finishedAt));
  const remindersSent = LADDER_PRIZE_CLAIM_REMINDER_DAYS_LEFT.filter((days) => days >= REMINDER_DAYS_LEFT);
  const id = payoutId(testUser.userId);
  const seasonStartsAt = new Date(finishedAt.getTime() - 90 * DAY_MS);
  await Promise.all(MAESTRO_PRIZE_CASH_FIXTURE_USERS.map(writeFixtureUser));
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
    registrationOpensAt: new Date(finishedAt.getTime() - 120 * DAY_MS),
    registrationClosesAt: new Date(finishedAt.getTime() - 60 * DAY_MS),
    seasonStartsAt,
    seasonStartedAt: seasonStartsAt,
    playoffStartsAt: new Date(finishedAt.getTime() - 30 * DAY_MS),
    entryFee: ENTRY_FEE,
    payoutStructure: maestroPlayoffPayoutStructure(ENTRY_FEE),
    currencyType: "GBP",
    minRank: 0,
    maxPlayers: SIZE,
    participantCount: SIZE,
    prizesDistributed: true,
    createdBy: testUser.userId,
    createdAt: finishedAt,
    updatedBy: testUser.userId,
    updatedAt: finishedAt,
  });
  await Promise.all(
    [testUser, ...MAESTRO_PRIZE_CASH_FIXTURE_USERS].map((user, rank) =>
      setDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID, "ladderParticipants", user.userId), {
        ...buildLadderParticipant(user),
        ...standing(rank, seasonStartsAt),
      }),
    ),
  );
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
    cashDueSince: finishedAt,
    claimRemindersSent: reminder ? remindersSent : [],
    cashSent: 0,
    reason: null,
    review: null,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  });
  const prizeText = formatLadderPrizeWon({ cash: prize.cash, cp: 0 }, "GBP");
  const notify = (id, key, createdAt) =>
    setDoc(doc(db, "users", testUser.userId, "notifications", id), {
      ...notificationSchema,
      createdAt,
      recipientId: testUser.userId,
      senderId: "system",
      ...renderDefaultNotification(key, { prize: prizeText, deadline }),
      type: notificationTypes.INFORMATION.LADDER.TYPE,
      data: {
        ladderId: MAESTRO_PRIZE_CASH_LADDER_ID,
        tab: "Summary",
        action: LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
      },
    });
  const [bankDetailsId, ...reminderIds] = notificationIds(testUser.userId);
  await notify(bankDetailsId, "ladderPrizes.bankDetailsNeeded", finishedAt);
  if (reminder) {
    await Promise.all(
      remindersSent.map((days) =>
        notify(
          reminderIds[LADDER_PRIZE_CLAIM_REMINDER_DAYS_LEFT.indexOf(days)],
          "ladderPrizes.claimReminder",
          new Date(getLadderPrizeClaimDeadline(finishedAt).getTime() - days * DAY_MS),
        ),
      ),
    );
  }
  return { payoutId: id, cash: prize.cash, prize: prizeText, deadline };
};

export const deletePrizeCashWaiting = async ({ testUser }) => {
  if (!testUser?.userId) return null;
  await Promise.all(
    notificationIds(testUser.userId).map((id) => deleteDoc(doc(db, "users", testUser.userId, "notifications", id))),
  );
  await deleteDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID, LADDER_PRIZE_PAYOUTS_COLLECTION, payoutId(testUser.userId)));
  await Promise.all(
    [testUser.userId, ...MAESTRO_PRIZE_CASH_FIXTURE_USER_IDS].map((userId) =>
      deleteDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID, "ladderParticipants", userId)),
    ),
  );
  await deleteFixtureUsers(MAESTRO_PRIZE_CASH_FIXTURE_USER_IDS);
  await deleteDoc(doc(db, "ladders", MAESTRO_PRIZE_CASH_LADDER_ID));
  return { ladderId: MAESTRO_PRIZE_CASH_LADDER_ID };
};
