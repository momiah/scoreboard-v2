import { doc, setDoc } from "firebase/firestore";
import moment from "moment";
import { db } from "../../services/firebase.config";
import {
  LADDER_TYPE,
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  BOUNTY_XP,
  DECISIVE_WIN_MARGIN,
  buildLadderParticipant,
  computeGameXp,
  planLadderGameApproval,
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
  MAESTRO_HC_BONUS_DONE_MATCH_ID,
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
import { baselineProfileDetail, toPlayer } from "./seedRejectGameFlow";
import { checkedIn } from "./seedCompetitionsLadder";

export {
  HOME_COURT_VARIANT,
  MAESTRO_HC_LADDER_ID,
  MAESTRO_HC_MATCH_ID,
  MAESTRO_HC_BONUS_MATCH_ID,
  MAESTRO_HC_BONUS_DONE_MATCH_ID,
};

const GAMES_WON_PER_MATCH = 2;
const WINNING_SCORE = 21;
const LOSING_SCORE = 15;

/**
 * The record a player on a run of match wins would have (the longest bounty
 * run by default): every match won 2-0, each game scored through the
 * win-streak CP.
 */
const matchWinRunFields = (matches = BOUNTY_XP[0].streak) => {
  const games = matches * GAMES_WON_PER_MATCH;
  const margin = WINNING_SCORE - LOSING_SCORE;
  let competitionXP = 0;
  for (let streak = 1; streak <= games; streak += 1) {
    competitionXP += computeGameXp({
      streakType: "W",
      streakCount: streak,
      combinedWinnerXp: competitionXP,
      combinedLoserXp: competitionXP,
      winnerScore: WINNING_SCORE,
      loserScore: LOSING_SCORE,
    }).finalXp;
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

const reportedGame = (
  game,
  {
    winner,
    loser,
    at,
    posterId,
    winningScore = WINNING_SCORE,
    losingScore = LOSING_SCORE,
  },
) => {
  const winnerIsPoster = winner.userId === posterId;
  const winnerSide = {
    player1: toPlayer(winner),
    player2: null,
    score: winningScore,
  };
  const loserSide = {
    player1: toPlayer(loser),
    player2: null,
    score: losingScore,
  };
  return {
    ...game,
    team1: winnerIsPoster ? winnerSide : loserSide,
    team2: winnerIsPoster ? loserSide : winnerSide,
    gamescore: winnerIsPoster
      ? `${winningScore}-${losingScore}`
      : `${losingScore}-${winningScore}`,
    date: moment(at).format("DD-MM-YYYY"),
    reportedAt: at,
    reportedTime: moment(at).format("HH:mm"),
    result: {
      winner: {
        team: winnerIsPoster ? "Team 1" : "Team 2",
        players: [winner.userId],
        score: winningScore,
      },
      loser: {
        team: winnerIsPoster ? "Team 2" : "Team 1",
        players: [loser.userId],
        score: losingScore,
      },
    },
    approvalStatus: "Pending",
    reporter: winner.userId,
    numberOfApprovals: 0,
    numberOfDeclines: 0,
    approvers: [],
  };
};

/**
 * Plays a best-of-3 match the winner takes 2-1 through the shared
 * planLadderGameApproval, so the match, its recorded bonuses and both
 * participants come out as production would have written them. The winner
 * loses game 1 by the Assassin margin, then wins games 2 and 3 on negative CP.
 */
const playMatchWonTwoOne = async ({
  match,
  winner,
  loser,
  participants,
  playedAt,
}) => {
  let current = { ...checkedIn(match, playedAt), gameReportedAt: {} };
  let currentParticipants = participants;
  let users = [winner, loser].map((player) => ({
    ...player,
    profileDetail: baselineProfileDetail(500),
  }));
  const results = [
    {
      matchWinnerWins: false,
      losingScore: WINNING_SCORE - DECISIVE_WIN_MARGIN,
    },
    { matchWinnerWins: true, losingScore: LOSING_SCORE },
    { matchWinnerWins: true, losingScore: LOSING_SCORE },
  ];
  for (let index = 0; index < results.length; index += 1) {
    const { matchWinnerWins, losingScore } = results[index];
    const gameWinner = matchWinnerWins ? winner : loser;
    const gameLoser = matchWinnerWins ? loser : winner;
    const at = new Date(playedAt.getTime() + (index + 1) * 15 * 60 * 1000);
    const games = [...current.games];
    games[index] = reportedGame(games[index], {
      winner: gameWinner,
      loser: gameLoser,
      at,
      posterId: match.createdBy,
      losingScore,
    });
    current = {
      ...current,
      games,
      gameReportedAt: { ...current.gameReportedAt, [games[index].gameId]: at },
    };
    const plan = await planLadderGameApproval({
      match: current,
      gameId: games[index].gameId,
      actor: {
        kind: "user",
        userId: gameLoser.userId,
        username: gameLoser.username,
      },
      ladderStatus: LADDER_STATUS.REGISTRATION_CLOSED,
      participants: currentParticipants,
      users,
      ladderTeams: [],
      now: new Date(at.getTime() + 10 * 60 * 1000),
    });
    if (!plan.ok) {
      throw new Error(`seedHomeCourtFlow: approval refused (${plan.reason})`);
    }
    current = plan.nextMatch;
    currentParticipants = plan.participants;
    users = plan.users;
  }
  if (current.matchStatus !== LADDER_MATCH_STATUS.COMPLETED) {
    throw new Error("seedHomeCourtFlow: the bonus match did not complete");
  }
  return { match: current, participants: currentParticipants };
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
    maxPlayers: bonusOpponent ? 3 : 2,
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

    const playedAt = moment().subtract(2, "days").hour(18).startOf("hour");
    const { match, participants } = await playMatchWonTwoOne({
      match: {
        ...postedMatchDocument({
          matchId: MAESTRO_HC_BONUS_DONE_MATCH_ID,
          createdBy: otherSubmitter.userId,
          participants: [otherSubmitter.userId, testUser.userId],
          ladderType: LADDER_TYPE.SINGLES,
        }),
        matchDate: playedAt.format("DD-MM-YYYY"),
        createdAt: moment(playedAt).subtract(3, "days").toDate(),
        matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
        acceptedBy: testUser.userId,
        acceptedAt: moment(playedAt).subtract(2, "days").toDate(),
      },
      winner: { ...toPlayer(testUser), username: testUser.username ?? "" },
      loser: { ...toPlayer(otherSubmitter), username: otherSubmitter.username },
      participants: [
        {
          ...buildLadderParticipant(testUser),
          ...homeCourtEntrantFields(homeCourt),
        },
        {
          ...buildLadderParticipant(otherSubmitter),
          ...farHomeCourtEntrantFields(),
          ...matchWinRunFields(BOUNTY_XP[BOUNTY_XP.length - 1].streak),
        },
      ],
      playedAt: playedAt.toDate(),
    });
    await setDoc(
      doc(
        db,
        "ladders",
        MAESTRO_HC_LADDER_ID,
        "ladderMatches",
        MAESTRO_HC_BONUS_DONE_MATCH_ID,
      ),
      match,
    );
    await Promise.all(
      participants.map((participant) =>
        setDoc(
          doc(
            db,
            "ladders",
            MAESTRO_HC_LADDER_ID,
            "ladderParticipants",
            participant.userId,
          ),
          participant,
        ),
      ),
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
