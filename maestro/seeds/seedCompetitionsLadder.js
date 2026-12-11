import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
} from "firebase/firestore";
import moment from "moment";
import { db } from "../../services/firebase.config";
import {
  buildFixtureUser,
  deleteFixtureUsers,
  writeFixtureUser,
} from "../fixtures/fixtureUsers";
import {
  LADDER_TYPE,
  LADDER_STATUS,
  LADDER_MATCH_STATUS,
  createLadderMatchGames,
  buildLadderParticipant,
  planLadderGameApproval,
  PAYOUT_STRUCTURE,
} from "@shared";
import { baselineProfileDetail, toPlayer } from "./seedRejectGameFlow";

export const MAESTRO_CL_LADDER_ID = "maestro-competitions-ladder";
export const MAESTRO_CL_AWAITING_MATCH_ID =
  "maestro-competitions-ladder-awaiting";
export const MAESTRO_CL_NEXT_MATCH_ID = "maestro-competitions-ladder-next";
const COMPLETED_MATCH_ID = "maestro-competitions-ladder-completed";
const LADDER_NAME = "Maestro Competitions Ladder";
const BEST_OF = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const OPPONENTS = [
  ["maestro-cl-opponent-1", "Alex", "Turner"],
  ["maestro-cl-opponent-2", "Bea", "Collins"],
  ["maestro-cl-opponent-3", "Chris", "Doyle"],
  ["maestro-cl-opponent-4", "Dana", "Evans"],
  ["maestro-cl-opponent-5", "Eli", "Foster"],
  ["maestro-cl-opponent-6", "Fran", "Gibbs"],
].map(([userId, firstName, lastName]) => ({
  userId,
  firstName,
  lastName,
  username: `${firstName.toLowerCase()}_${lastName.toLowerCase()}`,
}));

export const MAESTRO_CL_FIXTURE_USER_IDS = OPPONENTS.map((o) => o.userId);

const court = {
  courtId: "maestro-competitions-court",
  courtName: "Maestro Sports Centre",
  location: { city: "London", country: "United Kingdom", countryCode: "GB" },
};

const dayAt = (offsetDays, hour) => {
  const date = moment().startOf("day").add(offsetDays, "days").hour(hour);
  return { date, matchDate: date.format("DD-MM-YYYY") };
};

const baseMatch = ({ id, testUser, opponent, offsetDays, createdAt }) => {
  const { matchDate } = dayAt(offsetDays, 18);
  return {
    ladderMatchId: id,
    court,
    bestOf: BEST_OF,
    matchDate,
    matchTime: { start: "18:00" },
    courtFee: 0,
    currencyType: "GBP",
    participants: [opponent.userId, testUser.userId],
    games: createLadderMatchGames(BEST_OF, id),
    matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
    shuttleType: "Feather",
    createdBy: opponent.userId,
    createdAt,
    acceptedBy: testUser.userId,
    acceptedAt: new Date(createdAt.getTime() + HOUR_MS),
    ladderType: LADDER_TYPE.SINGLES,
    lastUpdated: new Date(createdAt.getTime() + HOUR_MS),
  };
};

export const checkedIn = (match, at) => ({
  ...match,
  checkIn: {
    checkedInBy: match.participants,
    checkedInAt: Object.fromEntries(match.participants.map((id) => [id, at])),
    completed: true,
    completedAt: at,
  },
});

const reportGame = (shell, { winner, loser, reporter, at }) => ({
  ...shell,
  team1: { player1: toPlayer(winner), player2: null, score: 21 },
  team2: { player1: toPlayer(loser), player2: null, score: 16 },
  gamescore: "21-16",
  date: moment(at).format("DD-MM-YYYY"),
  reportedAt: at,
  reportedTime: moment(at).format("HH:mm"),
  result: {
    winner: { team: "Team 1", players: [winner.userId], score: 21 },
    loser: { team: "Team 2", players: [loser.userId], score: 16 },
  },
  approvalStatus: "Pending",
  reporter: reporter.userId,
  numberOfApprovals: 0,
  numberOfDeclines: 0,
  approvers: [],
});

const playCompletedMatch = async ({
  match,
  testUser,
  opponent,
  participants,
  users,
  playedAt,
}) => {
  let current = {
    ...checkedIn(match, playedAt),
    gameReportedAt: {},
  };
  let currentParticipants = participants;
  let currentUsers = users;
  for (let index = 0; index < 3; index += 1) {
    const at = new Date(playedAt.getTime() + (index + 1) * 15 * 60 * 1000);
    const games = [...current.games];
    games[index] = reportGame(games[index], {
      winner: testUser,
      loser: opponent,
      reporter: testUser,
      at,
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
        userId: opponent.userId,
        username: opponent.username,
      },
      ladderStatus: LADDER_STATUS.REGISTRATION_CLOSED,
      participants: currentParticipants,
      users: currentUsers,
      ladderTeams: [],
      now: new Date(at.getTime() + 10 * 60 * 1000),
    });
    if (!plan.ok)
      throw new Error(
        `seedCompetitionsLadder: approval refused (${plan.reason})`,
      );
    current = plan.nextMatch;
    currentParticipants = plan.participants;
    currentUsers = plan.users;
  }
  if (current.matchStatus !== LADDER_MATCH_STATUS.COMPLETED) {
    throw new Error(
      "seedCompetitionsLadder: the completed match did not complete",
    );
  }
  return { match: current, participants: currentParticipants };
};

const clearLadderTree = async () => {
  await Promise.all(
    ["ladderMatches", "ladderParticipants"].map(async (sub) => {
      const snap = await getDocs(
        collection(db, "ladders", MAESTRO_CL_LADDER_ID, sub),
      );
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    }),
  );
};

export const cleanupCompetitionsLadderTestData = async () => {
  await clearLadderTree();
  await deleteDoc(doc(db, "ladders", MAESTRO_CL_LADDER_ID));
  await deleteFixtureUsers(MAESTRO_CL_FIXTURE_USER_IDS);
  return { ladders: [MAESTRO_CL_LADDER_ID] };
};

export const seedCompetitionsLadder = async ({
  testUser,
  withAwaitingApproval = true,
}) => {
  if (!testUser?.userId) {
    throw new Error(
      "seedCompetitionsLadder: testUser with a userId is required",
    );
  }

  await Promise.all(
    OPPONENTS.map((opponent) =>
      writeFixtureUser({
        ...opponent,
        profileDetail: baselineProfileDetail(100),
      }),
    ),
  );

  await clearLadderTree();
  const now = Date.now();
  await setDoc(doc(db, "ladders", MAESTRO_CL_LADDER_ID), {
    ladderId: MAESTRO_CL_LADDER_ID,
    name: LADDER_NAME,
    description:
      "Seeded by maestro/seeds/seedCompetitionsLadder.js for Maestro E2E tests. Safe to ignore.",
    image: "",
    region: "London",
    city: "London",
    countryCode: "GB",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: "Mixed",
    courtIds: [],
    status: LADDER_STATUS.REGISTRATION_CLOSED,
    registrationOpensAt: new Date(now - 30 * DAY_MS),
    seasonStartsAt: new Date(now - 14 * DAY_MS),
    seasonStartedAt: new Date(now - 14 * DAY_MS),
    registrationClosesAt: new Date(now - DAY_MS),
    playoffStartsAt: new Date(now + 30 * DAY_MS),
    entryFee: 0,
    payoutStructure: PAYOUT_STRUCTURE.LINEAR,
    currencyType: "GBP",
    minRank: 0,
    maxPlayers: 16,
    participantCount: OPPONENTS.length + 1,
    prizesDistributed: false,
    createdBy: testUser.userId,
    createdAt: new Date(now - 30 * DAY_MS),
    updatedBy: testUser.userId,
    updatedAt: new Date(now - DAY_MS),
  });

  const joinedAt = new Date(now - 20 * DAY_MS);
  const participants = [testUser, ...OPPONENTS].map((user) => ({
    ...buildLadderParticipant(user),
    joinedAt,
  }));
  const users = [
    buildFixtureUser({
      ...testUser,
      profileDetail: baselineProfileDetail(100),
    }),
  ].concat(
    OPPONENTS.map((o) =>
      buildFixtureUser({ ...o, profileDetail: baselineProfileDetail(100) }),
    ),
  );

  const [completedOpp, awaitingOpp, ...upcomingOpps] = OPPONENTS;
  const completed = await playCompletedMatch({
    match: baseMatch({
      id: COMPLETED_MATCH_ID,
      testUser,
      opponent: completedOpp,
      offsetDays: -6,
      createdAt: new Date(now - 8 * DAY_MS),
    }),
    testUser,
    opponent: completedOpp,
    participants,
    users,
    playedAt: dayAt(-6, 18).date.toDate(),
  });

  const yesterday = dayAt(-1, 18).date.toDate();
  const reportedAt = new Date(now - 2 * HOUR_MS);
  const awaitingBase = checkedIn(
    baseMatch({
      id: MAESTRO_CL_AWAITING_MATCH_ID,
      testUser,
      opponent: awaitingOpp,
      offsetDays: -1,
      createdAt: new Date(now - 5 * DAY_MS),
    }),
    yesterday,
  );
  const awaitingGames = [...awaitingBase.games];
  if (withAwaitingApproval) {
    awaitingGames[0] = reportGame(awaitingGames[0], {
      winner: awaitingOpp,
      loser: testUser,
      reporter: awaitingOpp,
      at: reportedAt,
    });
  }
  const awaiting = withAwaitingApproval
    ? {
        ...awaitingBase,
        games: awaitingGames,
        gameReportedAt: { [awaitingGames[0].gameId]: reportedAt },
        lastUpdated: reportedAt,
      }
    : null;

  const upcoming = upcomingOpps.map((opponent, index) =>
    baseMatch({
      id:
        index === 0
          ? MAESTRO_CL_NEXT_MATCH_ID
          : `maestro-competitions-ladder-upcoming-${index}`,
      testUser,
      opponent,
      offsetDays: index + 1,
      createdAt: new Date(now - (4 - index) * DAY_MS),
    }),
  );

  const matches = [
    completed.match,
    ...(awaiting ? [awaiting] : []),
    ...upcoming,
  ];
  await Promise.all([
    ...completed.participants.map((participant) =>
      setDoc(
        doc(
          db,
          "ladders",
          MAESTRO_CL_LADDER_ID,
          "ladderParticipants",
          participant.userId,
        ),
        participant,
      ),
    ),
    ...matches.map((match) =>
      setDoc(
        doc(
          db,
          "ladders",
          MAESTRO_CL_LADDER_ID,
          "ladderMatches",
          match.ladderMatchId,
        ),
        match,
      ),
    ),
  ]);

  return {
    ladderId: MAESTRO_CL_LADDER_ID,
    targetMatchId: withAwaitingApproval
      ? MAESTRO_CL_AWAITING_MATCH_ID
      : MAESTRO_CL_NEXT_MATCH_ID,
  };
};
