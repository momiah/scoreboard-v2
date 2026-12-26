import { collection, deleteDoc, doc, getDocs, setDoc } from "firebase/firestore";
import moment from "moment";

import { db } from "../../../services/firebase.config";
import { deleteFixtureUsers, writeFixtureUser } from "../../fixtures/fixtureUsers";
import { baselineProfileDetail } from "../seedRejectGameFlow";
import { buildSeedLadderTeam } from "../buildSeedLadderTeam";
import { deleteFixtureLadderRoster } from "../fixtureUserCleanup";
import { writeLadderOpenNotification } from "./seedMatchRatings";
import {
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  PAYOUT_STRUCTURE,
  buildLadderParticipant,
  createLadderMatchGames,
  planReportStrikes,
} from "@shared";
import { getLadderPlayerRating, getLadderTeamRating } from "../../../helpers/playerRatings";

const DAY_MS = 24 * 60 * 60 * 1000;
const MATCHES_PLAYED = 6;

export const MAESTRO_MM_RATING_LADDER_ID = "maestro-mm-rating-ladder";
export const MAESTRO_MM_RATING_DOUBLES_LADDER_ID = "maestro-mm-rating-doubles-ladder";
const LADDER_NAMES = {
  [MAESTRO_MM_RATING_LADDER_ID]: "Maestro Matchmaking Rating Ladder",
  [MAESTRO_MM_RATING_DOUBLES_LADDER_ID]: "Maestro Matchmaking Rating Doubles Ladder",
};

const POSTERS = [
  {
    key: "excellent",
    user: { userId: "maestro-mm-rating-good", firstName: "Gwen", lastName: "Good", username: "maestro_mm_gwen" },
    court: "Westway Sports Centre",
    stars: [5, 5, 4, 5, 5],
    strikes: [],
    played: MATCHES_PLAYED,
    time: "18:00",
  },
  {
    key: "poor",
    user: { userId: "maestro-mm-rating-poor", firstName: "Pete", lastName: "Poor", username: "maestro_mm_pete" },
    court: "Copper Box Arena",
    stars: [1, 2, 1, 2, 1],
    strikes: ["no_show", "abuse", "abuse", "harassment", "harassment"],
    played: MATCHES_PLAYED,
    time: "19:30",
  },
  {
    key: "new",
    user: { userId: "maestro-mm-rating-new", firstName: "Nia", lastName: "New", username: "maestro_mm_nia" },
    court: "Mile End Leisure Centre",
    stars: [],
    strikes: [],
    played: 1,
    time: "20:00",
  },
];

const DOUBLES_POSTERS = [
  { userId: "maestro-mm-rating-pair-a", firstName: "Ava", lastName: "Pair", username: "maestro_mm_ava" },
  { userId: "maestro-mm-rating-pair-b", firstName: "Ben", lastName: "Pair", username: "maestro_mm_ben" },
];
const DOUBLES_STARS = [4, 5, 4, 4, 5];
const DOUBLES_MATCH_ID = "maestro-mm-rating-doubles";

const FIXTURE_USER_IDS = [...POSTERS.map((poster) => poster.user.userId), ...DOUBLES_POSTERS.map((user) => user.userId)];

const matchId = (poster) => `maestro-mm-rating-${poster.key}`;
const reportId = (poster, reason, n) => `maestro-mm-rating-report-${poster.key}-${reason}-${n}`;

const ladderDoc = (ladderId, ladderType, participantCount, testUser) => ({
  ladderId,
  name: LADDER_NAMES[ladderId],
  description: "Seeded by maestro/seeds/ratings/seedMatchmakingRatings.js for Maestro E2E tests. Safe to ignore.",
  image: "",
  region: "Test",
  countryCode: "GB",
  ladderType,
  genderType: "Mixed",
  courtIds: [],
  status: LADDER_STATUS.REGISTRATION_CLOSED,
  registrationOpensAt: new Date(Date.now() - 30 * DAY_MS),
  registrationClosesAt: new Date(Date.now() - 20 * DAY_MS),
  seasonStartsAt: new Date(Date.now() - 20 * DAY_MS),
  seasonStartedAt: new Date(Date.now() - 20 * DAY_MS),
  playoffStartsAt: new Date(Date.now() + 30 * DAY_MS),
  entryFee: 0,
  payoutStructure: PAYOUT_STRUCTURE.LINEAR,
  currencyType: "GBP",
  minRank: 0,
  maxPlayers: 16,
  participantCount,
  prizesDistributed: false,
  createdBy: testUser.userId,
  createdAt: new Date(),
  updatedBy: testUser.userId,
  updatedAt: new Date(),
});

const postedMatch = ({ id, courtName, daysAhead, time, createdBy, participants, ladderType, teams }) => ({
  ladderMatchId: id,
  court: {
    courtId: `${id}-court`,
    courtName,
    location: { city: "London", country: "United Kingdom", countryCode: "GB", postCode: "E1 1AA", address: "1 Maestro Street", latitude: 51.5, longitude: -0.12 },
  },
  bestOf: 3,
  matchDate: moment().add(daysAhead, "days").format("DD-MM-YYYY"),
  matchTime: { start: time },
  courtFee: 0,
  currencyType: "GBP",
  shuttleType: "Feather",
  games: createLadderMatchGames(3, id),
  matchStatus: LADDER_MATCH_STATUS.POSTED,
  participants,
  createdBy,
  createdAt: new Date(),
  ladderType,
  ...(teams ? { teams } : {}),
});

const starHistory = ({ prefix, ladderId, stars, targetType = "player", teamKey = null }) =>
  stars.map((value, i) => ({
    matchId: `${prefix}-${i + 1}`,
    ladderId,
    fromUserId: `maestro-mm-rating-rater-${i + 1}`,
    stars: value,
    tags: [],
    targetType,
    teamKey,
    at: new Date(Date.now() - (5 + i * 3) * DAY_MS),
  }));

const posterProfile = (poster) => {
  let conduct = { strikes: {}, history: [] };
  poster.strikes.forEach((reason, i) => {
    const plan = planReportStrikes({
      report: {
        reportId: reportId(poster, reason, i + 1),
        ladderId: MAESTRO_MM_RATING_LADDER_ID,
        reason,
        target: { type: "player", userIds: [poster.user.userId], teamKey: null },
      },
      counts: [],
      users: [{ conduct }],
      mode: "apply",
      now: new Date(Date.now() - (10 + i * 5) * DAY_MS),
    });
    conduct = plan.userUpdates[0].conduct;
  });
  return {
    conduct,
    sportsmanship: {
      history: starHistory({
        prefix: `maestro-mm-rating-history-${poster.key}`,
        ladderId: MAESTRO_MM_RATING_LADDER_ID,
        stars: poster.stars,
      }),
    },
  };
};

const writeFixture = (user) =>
  writeFixtureUser({ ...user, email: `${user.userId}@example.com`, profileDetail: baselineProfileDetail(100) });

const playedRecord = (played) => ({
  numberOfWins: played,
  numberOfLosses: 0,
  matchResultLog: Array(played).fill("W"),
});

const seedSingles = async (testUser, expected) => {
  const ladderId = MAESTRO_MM_RATING_LADDER_ID;
  await deleteFixtureLadderRoster(ladderId);
  await setDoc(doc(db, "ladders", ladderId), ladderDoc(ladderId, LADDER_TYPE.SINGLES, POSTERS.length + 1, testUser));
  await setDoc(doc(db, "ladders", ladderId, "ladderParticipants", testUser.userId), buildLadderParticipant(testUser));
  for (const [index, poster] of POSTERS.entries()) {
    const profile = posterProfile(poster);
    await writeFixture(poster.user);
    await setDoc(doc(db, "users", poster.user.userId), profile, { merge: true });
    const participant = { ...buildLadderParticipant(poster.user), ...playedRecord(poster.played) };
    await setDoc(doc(db, "ladders", ladderId, "ladderParticipants", poster.user.userId), participant);
    await setDoc(
      doc(db, "ladders", ladderId, "ladderMatches", matchId(poster)),
      postedMatch({
        id: matchId(poster),
        courtName: poster.court,
        daysAhead: index + 1,
        time: poster.time,
        createdBy: poster.user.userId,
        participants: [poster.user.userId],
        ladderType: LADDER_TYPE.SINGLES,
      }),
    );
    const rating = getLadderPlayerRating(profile, ladderId, participant);
    expected[`mm-rating-${poster.key}-match`] = matchId(poster);
    expected[`mm-rating-${poster.key}-overall`] = String(rating.overall ?? "New");
  }
  await writeLadderOpenNotification({
    testUser,
    ladderId,
    ladderName: LADDER_NAMES[ladderId],
    matchId: matchId(POSTERS[0]),
    tab: "Matchmaking",
  });
};

const seedDoubles = async (testUser, expected) => {
  const ladderId = MAESTRO_MM_RATING_DOUBLES_LADDER_ID;
  await deleteFixtureLadderRoster(ladderId);
  await setDoc(doc(db, "ladders", ladderId), ladderDoc(ladderId, LADDER_TYPE.DOUBLES, DOUBLES_POSTERS.length, testUser));
  const team = buildSeedLadderTeam({ players: DOUBLES_POSTERS, createdBy: DOUBLES_POSTERS[0] });
  const stats = { ...team, ...playedRecord(MATCHES_PLAYED), joinedAt: new Date(Date.now() - 20 * DAY_MS) };
  const profiles = [];
  for (const user of DOUBLES_POSTERS) {
    const profile = {
      conduct: { strikes: {}, history: [] },
      sportsmanship: {
        history: starHistory({
          prefix: `maestro-mm-rating-history-pair-${user.userId}`,
          ladderId,
          stars: DOUBLES_STARS,
          targetType: "team",
          teamKey: team.teamKey,
        }),
      },
    };
    profiles.push(profile);
    await writeFixture(user);
    await setDoc(doc(db, "users", user.userId), profile, { merge: true });
    await setDoc(doc(db, "ladders", ladderId, "ladderMembers", user.userId), { teamKey: team.teamKey, userId: user.userId });
  }
  await setDoc(doc(db, "teams", team.teamKey), team);
  await setDoc(doc(db, "ladders", ladderId, "ladderTeams", team.teamKey), stats);
  await setDoc(
    doc(db, "ladders", ladderId, "ladderMatches", DOUBLES_MATCH_ID),
    postedMatch({
      id: DOUBLES_MATCH_ID,
      courtName: "Better Gym Bethnal Green",
      daysAhead: 2,
      time: "19:00",
      createdBy: DOUBLES_POSTERS[0].userId,
      participants: team.playerIds,
      ladderType: LADDER_TYPE.DOUBLES,
      teams: [{ teamId: team.teamKey, teamKey: team.teamKey, playerIds: team.playerIds }],
    }),
  );
  const rating = getLadderTeamRating(profiles, ladderId, stats);
  expected["mm-rating-doubles-match"] = DOUBLES_MATCH_ID;
  expected["mm-rating-doubles-overall"] = String(rating.overall ?? "New");
  await writeLadderOpenNotification({
    testUser,
    ladderId,
    ladderName: LADDER_NAMES[ladderId],
    matchId: DOUBLES_MATCH_ID,
    tab: "Matchmaking",
  });
};

export const seedMatchmakingRatings = async ({ testUser, format = "singles" }) => {
  if (!testUser?.userId) throw new Error("seedMatchmakingRatings: testUser with a userId is required");
  const expected = {};
  if (format === "doubles") await seedDoubles(testUser, expected);
  else await seedSingles(testUser, expected);
  return { expected };
};

export const cleanupMatchmakingRatings = async ({ testUser }) => {
  for (const ladderId of Object.keys(LADDER_NAMES)) {
    const matches = await getDocs(collection(db, "ladders", ladderId, "ladderMatches"));
    await Promise.all(matches.docs.map((d) => deleteDoc(d.ref)));
    const members = await getDocs(collection(db, "ladders", ladderId, "ladderMembers"));
    await Promise.all(members.docs.map((d) => deleteDoc(d.ref)));
    const teams = await getDocs(collection(db, "ladders", ladderId, "ladderTeams"));
    await Promise.all(teams.docs.map((d) => deleteDoc(doc(db, "teams", d.id))));
    await deleteFixtureLadderRoster(ladderId);
    await deleteDoc(doc(db, "ladders", ladderId));
    if (testUser?.userId) {
      await deleteDoc(doc(db, "users", testUser.userId, "notifications", `maestro-rating-open-${ladderId}`));
    }
  }
  await deleteFixtureUsers(FIXTURE_USER_IDS);
};
