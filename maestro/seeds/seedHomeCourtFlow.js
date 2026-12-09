import { doc, setDoc } from "firebase/firestore";
import moment from "moment";
import { db } from "../../services/firebase.config";
import {
  LADDER_TYPE,
  LADDER_MATCH_STATUS,
  BOUNTY_XP,
  GAME_XP_BASE,
  buildLadderParticipant,
  getWinStreakXpMultiplier,
} from "@shared";
import {
  HOME_COURT_VARIANT,
  MAESTRO_HC_LADDER_ID,
  MAESTRO_HC_LADDER_NAME,
  MAESTRO_HC_MATCH_ID,
  MAESTRO_HC_OPPONENT_ID,
  MAESTRO_HC_OTHER_SUBMITTER_ID,
  MAESTRO_HC_COURT_A_SINGLES_ID,
  MAESTRO_HC_COURT_C_SINGLES_ID,
  MAESTRO_HC_BONUS_MATCH_ID,
  MAESTRO_HC_COURT_FAR_ID,
  deleteUserSubmittedCourts,
  farHomeCourtEntrantFields,
  seedFarHomeCourt,
  homeCourtEntrantFields,
  postedMatchDocument,
  resetHomeCourtNotifications,
  seedFixtureUser,
  seedHomeCourtCourts,
  seedHomeCourtLadder,
} from "./homeCourtFixtures";

export {
  HOME_COURT_VARIANT,
  MAESTRO_HC_LADDER_ID,
  MAESTRO_HC_MATCH_ID,
  MAESTRO_HC_BONUS_MATCH_ID,
};

const GAMES_WON_PER_MATCH = 2;
const WINNING_SCORE = 21;
const LOSING_SCORE = 15;

/**
 * The record a player on the longest bounty-earning run of match wins would
 * have: every match won 2-0, each game scored through the win-streak CP.
 */
const matchWinRunFields = () => {
  const matches = BOUNTY_XP[0].streak;
  const games = matches * GAMES_WON_PER_MATCH;
  const margin = WINNING_SCORE - LOSING_SCORE;
  let competitionXP = 0;
  for (let streak = 1; streak <= games; streak += 1) {
    competitionXP += GAME_XP_BASE.WIN * getWinStreakXpMultiplier(streak);
  }
  return {
    competitionXP,
    numberOfWins: games,
    numberOfLosses: 0,
    numberOfGamesPlayed: games,
    winPercentage: 100,
    resultLog: Array(Math.min(games, 10)).fill("W"),
    matchResultLog: Array(matches).fill("W"),
    currentStreak: { type: "W", count: games },
    highestWinStreak: games,
    winStreak3: 1,
    winStreak5: 1,
    winStreak7: 1,
    totalPoints: games * WINNING_SCORE,
    totalPointDifference: games * margin,
    pointDifferenceLog: Array(Math.min(games, 10)).fill(margin),
    averagePointDifference: margin,
    lastActive: moment().subtract(1, "days").format("DD-MM-YYYY"),
  };
};

export const seedHomeCourtFlow = async ({
  testUser,
  homeCourt = HOME_COURT_VARIANT.NONE,
  extraLadderCourts = 0,
  ladderStatus = /** @type {string | undefined} */ (undefined),
  bonusOpponent = false,
}) => {
  if (!testUser?.userId) {
    throw new Error("seedHomeCourtFlow: testUser with a userId is required");
  }

  const opponent = {
    userId: MAESTRO_HC_OPPONENT_ID,
    firstName: "Maestro",
    lastName: "Opponent",
    username: "maestro_hc_opponent",
  };
  const otherSubmitter = {
    userId: MAESTRO_HC_OTHER_SUBMITTER_ID,
    firstName: "Maestro",
    lastName: "Submitter",
    username: "maestro_hc_other_submitter",
  };

  await Promise.all([
    seedFixtureUser(opponent, "maestro-hc-opponent@example.com"),
    seedFixtureUser(otherSubmitter, "maestro-hc-submitter@example.com"),
  ]);

  await deleteUserSubmittedCourts(testUser);
  await seedHomeCourtCourts({
    testUser,
    ladderId: MAESTRO_HC_LADDER_ID,
    ladderName: MAESTRO_HC_LADDER_NAME,
    ownPendingCourtId: MAESTRO_HC_COURT_A_SINGLES_ID,
    otherPendingCourtId: MAESTRO_HC_COURT_C_SINGLES_ID,
    extraCourts: extraLadderCourts,
  });
  if (bonusOpponent) await seedFarHomeCourt();

  await seedHomeCourtLadder({
    testUser,
    ladderId: MAESTRO_HC_LADDER_ID,
    ladderName: MAESTRO_HC_LADDER_NAME,
    ladderType: LADDER_TYPE.SINGLES,
    maxPlayers: 2,
    extraCourts: extraLadderCourts,
    extraCourtIds: bonusOpponent ? [MAESTRO_HC_COURT_FAR_ID] : [],
    ...(ladderStatus ? { status: ladderStatus } : {}),
  });

  await setDoc(
    doc(
      db,
      "ladders",
      MAESTRO_HC_LADDER_ID,
      "ladderParticipants",
      testUser.userId,
    ),
    {
      ...buildLadderParticipant(testUser),
      ...homeCourtEntrantFields(homeCourt),
    },
  );
  await setDoc(
    doc(
      db,
      "ladders",
      MAESTRO_HC_LADDER_ID,
      "ladderParticipants",
      opponent.userId,
    ),
    bonusOpponent
      ? {
          ...buildLadderParticipant(opponent),
          ...farHomeCourtEntrantFields(),
          ...matchWinRunFields(),
        }
      : buildLadderParticipant(opponent),
  );

  await setDoc(
    doc(
      db,
      "ladders",
      MAESTRO_HC_LADDER_ID,
      "ladderMatches",
      MAESTRO_HC_MATCH_ID,
    ),
    postedMatchDocument({
      matchId: MAESTRO_HC_MATCH_ID,
      createdBy: opponent.userId,
      participants: [opponent.userId],
      ladderType: LADDER_TYPE.SINGLES,
    }),
  );

  if (bonusOpponent) {
    await setDoc(
      doc(
        db,
        "ladders",
        MAESTRO_HC_LADDER_ID,
        "ladderMatches",
        MAESTRO_HC_BONUS_MATCH_ID,
      ),
      {
        ...postedMatchDocument({
          matchId: MAESTRO_HC_BONUS_MATCH_ID,
          createdBy: opponent.userId,
          participants: [opponent.userId, testUser.userId],
          ladderType: LADDER_TYPE.SINGLES,
        }),
        matchDate: moment().add(2, "days").format("DD-MM-YYYY"),
        matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
        acceptedBy: testUser.userId,
        acceptedAt: new Date(),
      },
    );
  }

  await resetHomeCourtNotifications({
    testUser,
    ladderId: MAESTRO_HC_LADDER_ID,
    ladderName: MAESTRO_HC_LADDER_NAME,
    extraTabs: bonusOpponent ? ["Schedule"] : [],
  });

  return {
    ladderId: MAESTRO_HC_LADDER_ID,
    homeCourt,
    matchStatus: LADDER_MATCH_STATUS.POSTED,
  };
};
