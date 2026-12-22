import {
  addDoc,
  collection,
  deleteDoc,
  getDocs,
  query,
  setDoc,
  doc,
  where,
} from "firebase/firestore";
import moment from "moment";
import { db } from "../../services/firebase.config";
import { writeFixtureUser } from "../fixtures/fixtureUsers";
import {
  LADDER_TYPE,
  LADDER_STATUS,
  LADDER_MATCH_STATUS,
  DISPUTES_COLLECTION,
  DISPUTE_STAGE,
  DISPUTE_EVENT_TYPE,
  createLadderMatchGames,
  buildLadderParticipant,
  notificationTypes,
  notificationSchema,
  PAYOUT_STRUCTURE,
  planLadderGameApproval,
} from "@shared";
import { baselineProfileDetail, toPlayer } from "./seedRejectGameFlow";
import { deleteFixtureLadderRoster } from "./fixtureUserCleanup";

export const MAESTRO_AG_LADDER_ID = "maestro-add-game-flow-ladder";
export const MAESTRO_AG_MATCH_ID = "maestro-add-game-flow-match";
export const MAESTRO_AG_OPPONENT_ID = "maestro-add-game-flow-opponent";
const BEST_OF = 5;
export const MAESTRO_AG_GAME_ID = `${MAESTRO_AG_MATCH_ID}-g1`;
export const MAESTRO_AG_DISPUTE_ID = "maestro-add-game-flow-dispute";

const DAYS_UNTIL_PLAYOFFS = 50;

const priorMatchId = (meeting) => `${MAESTRO_AG_MATCH_ID}-prior-${meeting}`;

/**
 * Plays `count` earlier matches between the test user and the opponent through
 * planLadderGameApproval, the scoring production runs, one a day before today:
 * the test user reports each game won 21-15 and the opponent approves it, until
 * the match is decided. Returns the completed matches and the participants and
 * users as that scoring left them, opponentMeetings included.
 */
export const playPriorLadderMeetings = async ({
  count,
  testUser,
  opponent,
  participants,
  users,
  bestOf,
  ladderStatus,
  matchFields,
}) => {
  let currentParticipants = participants;
  let currentUsers = users;
  const matches = [];
  for (let meeting = 1; meeting <= count; meeting += 1) {
    const playedAt = moment().subtract(count - meeting + 1, "days");
    const ladderMatchId = priorMatchId(meeting);
    let match = {
      ...matchFields,
      ladderMatchId,
      bestOf,
      matchDate: playedAt.format("DD-MM-YYYY"),
      createdAt: playedAt.toDate(),
      acceptedAt: playedAt.toDate(),
      checkIn: {
        checkedInBy: [testUser.userId, opponent.userId],
        checkedInAt: {
          [testUser.userId]: playedAt.toDate(),
          [opponent.userId]: playedAt.toDate(),
        },
        completed: true,
        completedAt: playedAt.toDate(),
      },
      games: createLadderMatchGames(bestOf, ladderMatchId),
      matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
      lastUpdated: playedAt.toDate(),
    };
    for (let index = 0; index < bestOf; index += 1) {
      const reportedAt = playedAt.clone().add(index * 20, "minutes");
      const games = [...match.games];
      games[index] = {
        ...games[index],
        team1: { player1: toPlayer(testUser), player2: null, score: 21 },
        team2: { player1: toPlayer(opponent), player2: null, score: 15 },
        gamescore: "21-15",
        date: reportedAt.format("DD-MM-YYYY"),
        reportedAt: reportedAt.toDate(),
        reportedTime: reportedAt.format("HH:mm"),
        result: {
          winner: { team: "Team 1", players: [testUser.userId], score: 21 },
          loser: { team: "Team 2", players: [opponent.userId], score: 15 },
        },
        approvalStatus: "Pending",
        reporter: testUser.userId,
        numberOfApprovals: 0,
        numberOfDeclines: 0,
        approvers: [],
      };
      const plan = await planLadderGameApproval({
        match: { ...match, games },
        gameId: games[index].gameId,
        actor: {
          kind: "user",
          userId: opponent.userId,
          username: opponent.username,
        },
        ladderStatus,
        participants: currentParticipants,
        users: currentUsers,
        ladderTeams: [],
        now: reportedAt.toDate(),
      });
      if (!plan.ok) {
        throw new Error(`playPriorLadderMeetings: ${plan.reason}`);
      }
      match = plan.nextMatch;
      currentParticipants = plan.participants;
      currentUsers = plan.users;
      if (plan.matchCompleted) break;
    }
    matches.push(match);
  }
  return { matches, participants: currentParticipants, users: currentUsers };
};

export const seedAddApproveGameFlow = async ({
  testUser,
  withReportedGame = false,
  priorApprovedGames = 0,
  extraPendingGames = 0,
  allCheckedIn = true,
  withOpponentDispute = false,
  ladderStatus = /** @type {string} */ (LADDER_STATUS.REGISTRATION_CLOSED),
  courtCoords = /** @type {{ latitude: number; longitude: number } | null} */ (
    null
  ),
  playoffStartsInDays = /** @type {number | null} */ (DAYS_UNTIL_PLAYOFFS),
  priorMeetings = 0,
}) => {
  if (!testUser?.userId) {
    throw new Error(
      "seedAddApproveGameFlow: testUser with a userId is required",
    );
  }

  const opponent = {
    userId: MAESTRO_AG_OPPONENT_ID,
    firstName: "Maestro",
    lastName: "Reporter",
    username: "maestro_ag_opponent",
  };

  const matchFields = {
    court: {
      courtId: "maestro-test-court",
      courtName: "Maestro Test Court",
      location: {
        city: "Test",
        country: "United Kingdom",
        countryCode: "GB",
        ...(courtCoords ?? {}),
      },
    },
    matchTime: { start: "18:00" },
    courtFee: 0,
    currencyType: "GBP",
    participants: [testUser.userId, opponent.userId],
    shuttleType: "Feather",
    createdBy: opponent.userId,
    acceptedBy: testUser.userId,
    ladderType: LADDER_TYPE.SINGLES,
  };

  const prior = await playPriorLadderMeetings({
    count: priorMeetings,
    testUser,
    opponent,
    participants: [
      buildLadderParticipant(testUser),
      buildLadderParticipant(opponent),
    ],
    users: [testUser, opponent].map((user) => ({
      userId: user.userId,
      username: user.username,
      profileDetail: baselineProfileDetail(100),
    })),
    bestOf: BEST_OF,
    ladderStatus,
    matchFields,
  });
  const profileDetailOf = (userId) =>
    prior.users.find((user) => user.userId === userId).profileDetail;
  const participantOf = (userId) =>
    prior.participants.find((participant) => participant.userId === userId);

  await writeFixtureUser({
    ...opponent,
    email: "maestro-add-game-opponent@example.com",
    profileDetail: profileDetailOf(opponent.userId),
  });

  await setDoc(
    doc(db, "users", testUser.userId),
    { profileDetail: profileDetailOf(testUser.userId) },
    { merge: true },
  );

  const today = moment().format("DD-MM-YYYY");
  const shells = createLadderMatchGames(BEST_OF, MAESTRO_AG_MATCH_ID);

  const opponentWinsGame = (shell, approvalStatus) => ({
    ...shell,
    team1: { player1: toPlayer(opponent), player2: null, score: 21 },
    team2: { player1: toPlayer(testUser), player2: null, score: 15 },
    gamescore: "21-15",
    date: today,
    reportedAt: new Date(),
    reportedTime: moment().format("HH:mm"),
    result: {
      winner: { team: "Team 1", players: [opponent.userId], score: 21 },
      loser: { team: "Team 2", players: [testUser.userId], score: 15 },
    },
    approvalStatus,
    reporter: opponent.userId,
    numberOfApprovals: approvalStatus === "approved" ? 1 : 0,
    numberOfDeclines: 0,
    approvers:
      approvalStatus === "approved"
        ? [{ userId: testUser.userId, username: testUser.username }]
        : [],
  });

  const reporterOriginal = {
    ...shells[0],
    team1: { player1: toPlayer(testUser), player2: null, score: 21 },
    team2: { player1: toPlayer(opponent), player2: null, score: 15 },
    gamescore: "21-15",
    date: today,
    reportedAt: new Date(),
    reportedTime: moment().format("HH:mm"),
    result: {
      winner: { team: "Team 1", players: [testUser.userId], score: 21 },
      loser: { team: "Team 2", players: [opponent.userId], score: 15 },
    },
    approvalStatus: "disputed",
    reporter: testUser.userId,
    numberOfApprovals: 0,
    numberOfDeclines: 0,
    approvers: [],
  };
  const opponentCorrection = {
    ...reporterOriginal,
    team1: { ...reporterOriginal.team1, score: 19 },
    team2: { ...reporterOriginal.team2, score: 21 },
    gamescore: "19-21",
    approvalStatus: "",
    result: {
      winner: { team: "Team 2", players: [opponent.userId], score: 21 },
      loser: { team: "Team 1", players: [testUser.userId], score: 19 },
    },
  };

  const games = shells.map((shell, index) => {
    if (index < priorApprovedGames) return opponentWinsGame(shell, "approved");
    if (
      withReportedGame &&
      index >= priorApprovedGames &&
      index <= priorApprovedGames + extraPendingGames
    ) {
      return opponentWinsGame(shell, "Pending");
    }
    return shell;
  });
  const seasonStart = priorMeetings
    ? moment().subtract(priorMeetings + 1, "days").toDate()
    : new Date();
  await deleteFixtureLadderRoster(MAESTRO_AG_LADDER_ID);
  await setDoc(doc(db, "ladders", MAESTRO_AG_LADDER_ID), {
    ladderId: MAESTRO_AG_LADDER_ID,
    name: "Maestro Add-Game Flow Ladder",
    description:
      "Seeded by devFunctions/seedAddApproveGameFlow.js for Maestro E2E tests. Safe to ignore.",
    image: "",
    region: "Test",
    countryCode: "GB",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: "Mixed",
    courtIds: [],
    status: ladderStatus,
    registrationOpensAt: seasonStart,
    registrationClosesAt: new Date(),
    seasonStartsAt: seasonStart,
    seasonStartedAt: seasonStart,
    playoffStartsAt:
      playoffStartsInDays === null
        ? new Date()
        : new Date(Date.now() + playoffStartsInDays * 24 * 60 * 60 * 1000),
    entryFee: 0,
    payoutStructure: PAYOUT_STRUCTURE.LINEAR,
    currencyType: "GBP",
    minRank: 0,
    maxPlayers: 2,
    participantCount: 2,
    prizesDistributed: false,
    createdBy: testUser.userId,
    createdAt: new Date(),
    updatedBy: testUser.userId,
    updatedAt: new Date(),
  });

  await setDoc(
    doc(
      db,
      "ladders",
      MAESTRO_AG_LADDER_ID,
      "ladderParticipants",
      testUser.userId,
    ),
    participantOf(testUser.userId),
  );
  await setDoc(
    doc(
      db,
      "ladders",
      MAESTRO_AG_LADDER_ID,
      "ladderParticipants",
      opponent.userId,
    ),
    participantOf(opponent.userId),
  );

  const matchesRef = collection(
    db,
    "ladders",
    MAESTRO_AG_LADDER_ID,
    "ladderMatches",
  );
  const staleMatches = await getDocs(matchesRef);
  await Promise.all(staleMatches.docs.map((d) => deleteDoc(d.ref)));
  await Promise.all(
    prior.matches.map((match) =>
      setDoc(doc(matchesRef, match.ladderMatchId), match),
    ),
  );

  const now = new Date();
  await setDoc(
    doc(matchesRef, MAESTRO_AG_MATCH_ID),
    {
      ...matchFields,
      ladderMatchId: MAESTRO_AG_MATCH_ID,
      bestOf: BEST_OF,
      matchDate: today,
      games,
      matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
      createdAt: now,
      acceptedAt: now,
      checkIn: allCheckedIn
        ? {
            checkedInBy: [testUser.userId, opponent.userId],
            checkedInAt: { [testUser.userId]: now, [opponent.userId]: now },
            completed: true,
            completedAt: now,
          }
        : {
            checkedInBy: [opponent.userId],
            checkedInAt: { [opponent.userId]: now },
            completed: false,
          },
      lastUpdated: now,
    },
  );

  const notificationsRef = collection(
    db,
    "users",
    testUser.userId,
    "notifications",
  );
  const staleNotifications = await getDocs(
    query(notificationsRef, where("data.matchId", "==", MAESTRO_AG_MATCH_ID)),
  );
  await Promise.all(staleNotifications.docs.map((d) => deleteDoc(d.ref)));

  const staleDisputes = await getDocs(
    query(
      collection(db, DISPUTES_COLLECTION),
      where("gameId", "==", MAESTRO_AG_GAME_ID),
    ),
  );
  await Promise.all(staleDisputes.docs.map((d) => deleteDoc(d.ref)));

  if (withOpponentDispute) {
    await setDoc(doc(db, DISPUTES_COLLECTION, MAESTRO_AG_DISPUTE_ID), {
      disputeId: MAESTRO_AG_DISPUTE_ID,
      ladderId: MAESTRO_AG_LADDER_ID,
      ladderName: "Maestro Add-Game Flow Ladder",
      ladderType: LADDER_TYPE.SINGLES,
      ladderMatchId: MAESTRO_AG_MATCH_ID,
      gameId: MAESTRO_AG_GAME_ID,
      originalGame: reporterOriginal,
      disputedGame: opponentCorrection,
      openedBy: opponent.userId,
      participantIds: [testUser.userId, opponent.userId],
      stage: DISPUTE_STAGE.UNDER_REVIEW,
      events: [
        {
          type: DISPUTE_EVENT_TYPE.OPENED,
          stage: DISPUTE_STAGE.UNDER_REVIEW,
          createdBy: opponent.userId,
          createdAt: now,
          note: "Maestro E2E seed: the reporter entered the wrong score.",
        },
      ],
      evidenceDueAt: null,
      resolution: null,
      finalGame: null,
      adminNotes: null,
      matchDate: today,
      matchTime: { start: "18:00" },
      courtName: "Maestro Test Court",
      createdAt: now,
      resolvedAt: null,
      resolvedBy: null,
    });
    await addDoc(notificationsRef, {
      ...notificationSchema,
      createdAt: new Date(Date.now() + 1),
      recipientId: testUser.userId,
      senderId: opponent.userId,
      message: `${opponent.firstName} ${opponent.lastName} disputed a game in Maestro Add-Game Flow Ladder`,
      type: notificationTypes.INFORMATION.LADDER_DISPUTE.TYPE,
      data: {
        disputeId: MAESTRO_AG_DISPUTE_ID,
        ladderId: MAESTRO_AG_LADDER_ID,
      },
    });
  }

  await addDoc(notificationsRef, {
    ...notificationSchema,
    createdAt: new Date(),
    recipientId: testUser.userId,
    senderId: opponent.userId,
    message: `${opponent.firstName} ${opponent.lastName} accepted your ladder match at Maestro Test Court`,
    type: notificationTypes.INFORMATION.LADDER_MATCH_ACCEPTED.TYPE,
    data: {
      ladderId: MAESTRO_AG_LADDER_ID,
      matchId: MAESTRO_AG_MATCH_ID,
      ladderType: LADDER_TYPE.SINGLES,
    },
  });

  if (withReportedGame) {
    for (let offset = 0; offset <= extraPendingGames; offset += 1) {
      await addDoc(notificationsRef, {
        ...notificationSchema,
        createdAt: new Date(Date.now() + offset),
        recipientId: testUser.userId,
        senderId: opponent.userId,
        message:
          offset === 0
            ? `${opponent.firstName} ${opponent.lastName} has just reported a score in Maestro Add-Game Flow Ladder ladder`
            : `${opponent.firstName} ${opponent.lastName} has just submitted result number ${offset + 1} in Maestro Add-Game Flow Ladder ladder`,
        type: notificationTypes.ACTION.ADD_GAME.LADDER,
        data: {
          ladderId: MAESTRO_AG_LADDER_ID,
          matchId: MAESTRO_AG_MATCH_ID,
          gameId: shells[priorApprovedGames + offset].gameId,
        },
      });
    }
  }

  return {
    ladderId: MAESTRO_AG_LADDER_ID,
    matchId: MAESTRO_AG_MATCH_ID,
    gameId: MAESTRO_AG_GAME_ID,
    opponentId: opponent.userId,
  };
};
