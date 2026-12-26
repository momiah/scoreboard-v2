import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import moment from "moment";

import { db } from "../../../services/firebase.config";
import { deleteFixtureUsers, writeFixtureUser } from "../../fixtures/fixtureUsers";
import { baselineProfileDetail, toPlayer } from "../seedRejectGameFlow";
import { buildSeedLadderTeam } from "../buildSeedLadderTeam";
import { deleteFixtureLadderRoster } from "../fixtureUserCleanup";
import {
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  PAYOUT_STRUCTURE,
  REPORT_STATUS,
  SPORTSMANSHIP_RATINGS_SUBCOLLECTION,
  SPORTSMANSHIP_RATING_WINDOW_HOURS,
  buildLadderParticipant,
  getSportsmanshipRatingClosesAt,
  notificationSchema,
  notificationTypes,
  planReportStrikes,
  planSportsmanshipRelease,
  renderDefaultNotification,
} from "@shared";
import { getGlobalPlayerRating, getLadderPlayerRating } from "../../../helpers/playerRatings";
import { formatDisplayName } from "../../../helpers/formatDisplayName";
import { fetchLadderMatchesPlayed } from "../../../services/playerRatings";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const MAESTRO_RATING_LADDER_ID = "maestro-rating-ladder";
export const MAESTRO_RATING_DOUBLES_LADDER_ID = "maestro-rating-doubles-ladder";
export const MAESTRO_RATING_MATCH_ID = "maestro-rating-match";
export const MAESTRO_RATING_DOUBLES_MATCH_ID = "maestro-rating-doubles-match";
const HISTORY_MATCH_PREFIX = "maestro-rating-history-";
const HISTORY_MATCHES = 6;
const REPORT_ID = "maestro-rating-report-no-show";

const OPPONENT = { userId: "maestro-rating-opponent", firstName: "Jordan", lastName: "Rater", username: "maestro_rating_jordan" };
const PARTNER = { userId: "maestro-rating-partner", firstName: "Sam", lastName: "Partner", username: "maestro_rating_sam" };
const OPP1 = { userId: "maestro-rating-opp1", firstName: "Dee", lastName: "Rival", username: "maestro_rating_dee" };
const OPP2 = { userId: "maestro-rating-opp2", firstName: "Raj", lastName: "Rival", username: "maestro_rating_raj" };
const FIXTURE_USERS = [OPPONENT, PARTNER, OPP1, OPP2];

const OPPONENT_STARS = 5;
const OPPONENT_TAGS = ["Fair line calls", "Friendly"];

const ladderDoc = (ladderId, name, ladderType, testUser) => ({
  ladderId,
  name,
  description: "Seeded by maestro/seeds/ratings/seedMatchRatings.js for Maestro E2E tests. Safe to ignore.",
  image: "",
  region: "Test",
  countryCode: "GB",
  ladderType,
  genderType: "Mixed",
  courtIds: [],
  status: LADDER_STATUS.REGISTRATION_CLOSED,
  registrationOpensAt: new Date(Date.now() - 30 * 24 * HOUR_MS),
  registrationClosesAt: new Date(Date.now() - 20 * 24 * HOUR_MS),
  seasonStartsAt: new Date(Date.now() - 20 * 24 * HOUR_MS),
  seasonStartedAt: new Date(Date.now() - 20 * 24 * HOUR_MS),
  playoffStartsAt: new Date(Date.now() + 30 * 24 * HOUR_MS),
  entryFee: 0,
  payoutStructure: PAYOUT_STRUCTURE.LINEAR,
  currencyType: "GBP",
  minRank: 0,
  maxPlayers: 16,
  participantCount: ladderType === LADDER_TYPE.DOUBLES ? 4 : 2,
  prizesDistributed: false,
  createdBy: testUser.userId,
  createdAt: new Date(),
  updatedBy: testUser.userId,
  updatedAt: new Date(),
});

const playedGame = (matchId, n, userSide, opponentSide, userScore, opponentScore, playedAt) => {
  const userWon = userScore > opponentScore;
  const player = (users) => ({ player1: toPlayer(users[0]), player2: users[1] ? toPlayer(users[1]) : null });
  return {
    gameId: `${matchId}-g${n}`,
    gameNumber: n,
    gamescore: `${userScore}-${opponentScore}`,
    date: moment(playedAt).format("DD-MM-YYYY"),
    reportedAt: playedAt,
    reportedTime: moment(playedAt).format("HH:mm"),
    team1: { ...player(userSide), score: userScore },
    team2: { ...player(opponentSide), score: opponentScore },
    result: {
      winner: {
        team: userWon ? "Team 1" : "Team 2",
        players: (userWon ? userSide : opponentSide).map((u) => u.userId),
        score: Math.max(userScore, opponentScore),
      },
      loser: {
        team: userWon ? "Team 2" : "Team 1",
        players: (userWon ? opponentSide : userSide).map((u) => u.userId),
        score: Math.min(userScore, opponentScore),
      },
    },
    approvalStatus: "approved",
    reporter: userSide[0].userId,
    numberOfApprovals: 1,
    numberOfDeclines: 0,
    approvers: [{ userId: opponentSide[0].userId, username: opponentSide[0].username }],
  };
};

const completedMatch = ({ matchId, userSide, opponentSide, completedAt, teams, ladderType }) => {
  const startedAt = new Date(completedAt.getTime() - HOUR_MS);
  const participants = [...userSide, ...opponentSide].map((u) => u.userId);
  return {
    ladderMatchId: matchId,
    court: {
      courtId: "maestro-test-court",
      courtName: "Maestro Test Court",
      location: { city: "Test", country: "United Kingdom", countryCode: "GB" },
    },
    bestOf: 3,
    matchDate: moment(startedAt).format("DD-MM-YYYY"),
    matchTime: { start: moment(startedAt).format("HH:mm") },
    courtFee: 0,
    currencyType: "GBP",
    participants,
    ...(teams ? { teams } : {}),
    games: [
      playedGame(matchId, 1, userSide, opponentSide, 21, 17, startedAt),
      playedGame(matchId, 2, userSide, opponentSide, 18, 21, startedAt),
      playedGame(matchId, 3, userSide, opponentSide, 21, 15, startedAt),
    ],
    matchStatus: LADDER_MATCH_STATUS.COMPLETED,
    completedAt,
    shuttleType: "Feather",
    createdBy: opponentSide[0].userId,
    createdAt: new Date(startedAt.getTime() - 24 * HOUR_MS),
    acceptedBy: userSide[0].userId,
    acceptedAt: new Date(startedAt.getTime() - 24 * HOUR_MS),
    checkIn: {
      checkedInBy: participants,
      checkedInAt: Object.fromEntries(participants.map((id) => [id, startedAt])),
      completed: true,
      completedAt: startedAt,
    },
    ladderType,
    lastUpdated: completedAt,
    ratingsPending: true,
  };
};

const writeNotification = async ({ key, recipientId, opponent, ladderId, matchId, createdAt }) => {
  const rendered = renderDefaultNotification(key, { opponent });
  const prefix = {
    "ladderMatch.ratePrompt": "rating-prompt",
    "ladderMatch.ratingWaiting": "rating-waiting",
    "ladderMatch.ratingsRevealed": "ratings-revealed",
  }[key];
  await setDoc(doc(db, "users", recipientId, "notifications", `${prefix}-${matchId}-${recipientId}`), {
    ...notificationSchema,
    createdAt,
    recipientId,
    senderId: "system",
    type: rendered.type,
    ...(rendered.title ? { title: rendered.title } : {}),
    message: rendered.message,
    data: { ladderId, matchId },
  });
};

export const writeLadderOpenNotification = async ({ testUser, ladderId, ladderName, matchId, tab = "Schedule" }) => {
  await setDoc(doc(db, "users", testUser.userId, "notifications", `maestro-rating-open-${ladderId}`), {
    ...notificationSchema,
    createdAt: new Date(),
    recipientId: testUser.userId,
    senderId: "system",
    type: notificationTypes.INFORMATION.LADDER.TYPE,
    message: `Maestro: open ${ladderName} on ${tab}`,
    data: { ladderId, tab, matchId },
  });
};

const clearRatings = async (ladderId, matchId) => {
  const snap = await getDocs(
    collection(db, "ladders", ladderId, "ladderMatches", matchId, SPORTSMANSHIP_RATINGS_SUBCOLLECTION),
  );
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

const withoutMatches = (history, prefix) =>
  (Array.isArray(history) ? history : []).filter((entry) => !String(entry?.matchId ?? "").startsWith(prefix));

/** Writes released ratings onto profiles the way the release function does. */
const releaseOntoProfiles = async (entries) => {
  const byUser = new Map();
  for (const entry of entries) byUser.set(entry.userId, [...(byUser.get(entry.userId) ?? []), entry.rating]);
  for (const [userId, ratings] of byUser) {
    const user = (await getDoc(doc(db, "users", userId))).data() ?? {};
    const kept = withoutMatches(user.sportsmanship?.history, ratings[0].matchId);
    await setDoc(doc(db, "users", userId), { sportsmanship: { history: [...kept, ...ratings] } }, { merge: true });
  }
};

/**
 * A played-out ladder match the test user can rate, at one `stage`:
 * `open` (asked to rate, nobody has yet), `opponentRated` (the opponent rated
 * first, so the user is told feedback is waiting) or `closed` (the window
 * ended with only the opponent's rating, released onto the user's profile).
 */
export const seedMatchRating = async ({ testUser, stage = "open", format = "singles" }) => {
  if (!testUser?.userId) throw new Error("seedMatchRating: testUser with a userId is required");
  const doubles = format === "doubles";
  const ladderId = doubles ? MAESTRO_RATING_DOUBLES_LADDER_ID : MAESTRO_RATING_LADDER_ID;
  const matchId = doubles ? MAESTRO_RATING_DOUBLES_MATCH_ID : MAESTRO_RATING_MATCH_ID;
  const ladderName = doubles ? "Maestro Rating Doubles Ladder" : "Maestro Rating Ladder";
  const ladderType = doubles ? LADDER_TYPE.DOUBLES : LADDER_TYPE.SINGLES;

  for (const user of FIXTURE_USERS) {
    await writeFixtureUser({ ...user, email: `${user.userId}@example.com`, profileDetail: baselineProfileDetail(100) });
  }

  const userSide = doubles ? [testUser, PARTNER] : [testUser];
  const opponentSide = doubles ? [OPP1, OPP2] : [OPPONENT];

  await deleteFixtureLadderRoster(ladderId);
  await setDoc(doc(db, "ladders", ladderId), ladderDoc(ladderId, ladderName, ladderType, testUser));

  let teams;
  if (doubles) {
    const userTeam = buildSeedLadderTeam({ players: userSide, createdBy: testUser });
    const opponentTeam = buildSeedLadderTeam({ players: opponentSide, createdBy: OPP1 });
    for (const team of [userTeam, opponentTeam]) {
      await setDoc(doc(db, "teams", team.teamKey), team);
      await setDoc(doc(db, "ladders", ladderId, "ladderTeams", team.teamKey), {
        ...team,
        joinedAt: new Date(Date.now() - 20 * 24 * HOUR_MS),
      });
      for (const playerId of team.playerIds) {
        await setDoc(doc(db, "ladders", ladderId, "ladderMembers", playerId), { teamKey: team.teamKey, userId: playerId });
      }
    }
    teams = [userTeam, opponentTeam].map((team) => ({ teamId: team.teamKey, teamKey: team.teamKey, playerIds: team.playerIds }));
  } else {
    for (const user of [testUser, OPPONENT]) {
      await setDoc(doc(db, "ladders", ladderId, "ladderParticipants", user.userId), buildLadderParticipant(user));
    }
  }

  const completedAt =
    stage === "closed"
      ? new Date(Date.now() - SPORTSMANSHIP_RATING_WINDOW_HOURS * HOUR_MS - 2 * MINUTE_MS)
      : new Date(Date.now() - 2 * MINUTE_MS);
  const match = completedMatch({ matchId, userSide, opponentSide, completedAt, teams, ladderType });
  await setDoc(doc(db, "ladders", ladderId, "ladderMatches", matchId), match);
  await clearRatings(ladderId, matchId);

  const testUserDoc = (await getDoc(doc(db, "users", testUser.userId))).data() ?? {};
  await setDoc(
    doc(db, "users", testUser.userId),
    { sportsmanship: { history: withoutMatches(testUserDoc.sportsmanship?.history, matchId) } },
    { merge: true },
  );

  const opponentDocs = await Promise.all(
    opponentSide.map(async (u) => (await getDoc(doc(db, "users", u.userId))).data() ?? u),
  );
  const opponentName = opponentDocs
    .map((u) => u.displayName || u.firstName || u.username || "your opponent")
    .join(" & ");
  const opponentScreenName = opponentDocs.map((u) => formatDisplayName(u)).join(" & ");
  const submissions = [];
  if (stage !== "open") {
    const ratedAt = new Date(completedAt.getTime() + MINUTE_MS);
    for (const rater of opponentSide) {
      const rating = { stars: OPPONENT_STARS, tags: OPPONENT_TAGS, createdAt: ratedAt };
      await setDoc(
        doc(db, "ladders", ladderId, "ladderMatches", matchId, SPORTSMANSHIP_RATINGS_SUBCOLLECTION, rater.userId),
        rating,
      );
      submissions.push({ ...rating, fromUserId: rater.userId });
    }
  }

  for (const user of userSide) {
    await writeNotification({
      key: "ladderMatch.ratePrompt",
      recipientId: user.userId,
      opponent: opponentName,
      ladderId,
      matchId,
      createdAt: completedAt,
    });
  }
  if (stage === "opponentRated") {
    await writeNotification({
      key: "ladderMatch.ratingWaiting",
      recipientId: testUser.userId,
      opponent: opponentName,
      ladderId,
      matchId,
      createdAt: new Date(completedAt.getTime() + MINUTE_MS),
    });
  }
  if (stage === "closed") {
    const closesAt = getSportsmanshipRatingClosesAt(match);
    const release = planSportsmanshipRelease({ match, ladderId, matchId, submissions, now: closesAt });
    await releaseOntoProfiles(release.entries);
    await setDoc(
      doc(db, "ladders", ladderId, "ladderMatches", matchId),
      { ratingsPending: false, ratingsReleasedAt: closesAt },
      { merge: true },
    );
    await writeNotification({
      key: "ladderMatch.ratingsRevealed",
      recipientId: testUser.userId,
      opponent: opponentName,
      ladderId,
      matchId,
      createdAt: closesAt,
    });
  }
  await writeLadderOpenNotification({ testUser, ladderId, ladderName, matchId });

  return {
    expected: {
      "rating-opponent": opponentName,
      "rating-opponent-screen": opponentScreenName,
      "rating-opponent-tag": OPPONENT_TAGS[0],
    },
  };
};

/**
 * The test user's rating over the last 12 months: one upheld no-show report
 * (its strike written through the shared planReportStrikes) and six played
 * ladder matches whose ratings were released, two of them flagging "Late".
 * Expected scores come from the same shared rating helpers the app uses.
 */
export const seedProfileRating = async ({ testUser }) => {
  if (!testUser?.userId) throw new Error("seedProfileRating: testUser with a userId is required");
  await writeFixtureUser({ ...OPPONENT, email: `${OPPONENT.userId}@example.com`, profileDetail: baselineProfileDetail(100) });

  await deleteFixtureLadderRoster(MAESTRO_RATING_LADDER_ID);
  await setDoc(
    doc(db, "ladders", MAESTRO_RATING_LADDER_ID),
    ladderDoc(MAESTRO_RATING_LADDER_ID, "Maestro Rating Ladder", LADDER_TYPE.SINGLES, testUser),
  );

  const starsByMatch = [5, 4, 4, 5, 3, 4];
  const entries = [];
  for (let i = 0; i < HISTORY_MATCHES; i += 1) {
    const matchId = `${HISTORY_MATCH_PREFIX}${i + 1}`;
    const completedAt = new Date(Date.now() - (10 + i * 7) * 24 * HOUR_MS);
    const match = completedMatch({
      matchId,
      userSide: [testUser],
      opponentSide: [OPPONENT],
      completedAt,
      ladderType: LADDER_TYPE.SINGLES,
    });
    const ratedAt = new Date(completedAt.getTime() + HOUR_MS);
    const submission = {
      fromUserId: OPPONENT.userId,
      stars: starsByMatch[i],
      tags: i < 2 ? ["Late"] : ["Fair line calls"],
      createdAt: ratedAt,
    };
    const closesAt = getSportsmanshipRatingClosesAt(match);
    await setDoc(doc(db, "ladders", MAESTRO_RATING_LADDER_ID, "ladderMatches", matchId), {
      ...match,
      ratingsPending: false,
      ratingsReleasedAt: closesAt,
    });
    await setDoc(
      doc(db, "ladders", MAESTRO_RATING_LADDER_ID, "ladderMatches", matchId, SPORTSMANSHIP_RATINGS_SUBCOLLECTION, OPPONENT.userId),
      { stars: submission.stars, tags: submission.tags, createdAt: ratedAt },
    );
    const release = planSportsmanshipRelease({
      match,
      ladderId: MAESTRO_RATING_LADDER_ID,
      matchId,
      submissions: [submission],
      now: closesAt,
    });
    entries.push(...release.entries.filter((entry) => entry.userId === testUser.userId));
  }

  const participant = {
    ...buildLadderParticipant(testUser),
    numberOfWins: HISTORY_MATCHES,
    numberOfLosses: 0,
    matchResultLog: Array(HISTORY_MATCHES).fill("W"),
  };
  await setDoc(doc(db, "ladders", MAESTRO_RATING_LADDER_ID, "ladderParticipants", testUser.userId), participant);
  await setDoc(
    doc(db, "ladders", MAESTRO_RATING_LADDER_ID, "ladderParticipants", OPPONENT.userId),
    buildLadderParticipant(OPPONENT),
  );

  const upheldAt = new Date(Date.now() - 40 * 24 * HOUR_MS);
  const report = {
    reportId: REPORT_ID,
    ladderId: MAESTRO_RATING_LADDER_ID,
    reason: "no_show",
    target: { type: "player", userIds: [testUser.userId], teamKey: null },
  };
  await setDoc(doc(db, "reports", REPORT_ID), {
    ...report,
    reporterId: OPPONENT.userId,
    description: "Maestro E2E seed: did not turn up.",
    status: REPORT_STATUS.APPROVED,
    createdAt: new Date(upheldAt.getTime() - 24 * HOUR_MS),
    resolvedAt: upheldAt,
  });

  const before = (await getDoc(doc(db, "users", testUser.userId))).data() ?? {};
  const cleanBefore = {
    ...before,
    conduct: { strikes: {}, history: [] },
  };
  const strikes = planReportStrikes({ report, counts: [], users: [cleanBefore], mode: "apply", now: upheldAt });
  const sportsmanship = {
    history: [...withoutMatches(before.sportsmanship?.history, HISTORY_MATCH_PREFIX), ...entries.map((e) => e.rating)],
  };
  await setDoc(
    doc(db, "users", testUser.userId),
    { conduct: strikes.userUpdates[0].conduct, sportsmanship },
    { merge: true },
  );

  const profile = { ...before, conduct: strikes.userUpdates[0].conduct, sportsmanship };
  const global = getGlobalPlayerRating(profile, await fetchLadderMatchesPlayed(testUser.userId));
  const ladder = getLadderPlayerRating(profile, MAESTRO_RATING_LADDER_ID, participant);
  await writeLadderOpenNotification({
    testUser,
    ladderId: MAESTRO_RATING_LADDER_ID,
    ladderName: "Maestro Rating Ladder",
    matchId: `${HISTORY_MATCH_PREFIX}1`,
    tab: "Summary",
  });

  return {
    expected: {
      "rating-overall": String(global.overall ?? "–"),
      "rating-reliability": String(global.reliability ?? "–"),
      "rating-conduct": String(global.conduct),
      "rating-sportsmanship": String(global.sportsmanship ?? "–"),
      "rating-ladder-overall": String(ladder.overall ?? "–"),
      "rating-flagged-late": "2",
      "rating-test-user-id": testUser.userId,
    },
  };
};

export const cleanupRatingTestData = async ({ testUser }) => {
  const ladderMatchIds = {
    [MAESTRO_RATING_LADDER_ID]: [
      MAESTRO_RATING_MATCH_ID,
      ...Array.from({ length: HISTORY_MATCHES }, (_, i) => `${HISTORY_MATCH_PREFIX}${i + 1}`),
    ],
    [MAESTRO_RATING_DOUBLES_LADDER_ID]: [MAESTRO_RATING_DOUBLES_MATCH_ID],
  };
  for (const [ladderId, matchIds] of Object.entries(ladderMatchIds)) {
    for (const matchId of matchIds) {
      await clearRatings(ladderId, matchId);
      await deleteDoc(doc(db, "ladders", ladderId, "ladderMatches", matchId));
      if (testUser?.userId) {
        for (const prefix of ["rating-prompt", "rating-waiting", "ratings-revealed"]) {
          await deleteDoc(doc(db, "users", testUser.userId, "notifications", `${prefix}-${matchId}-${testUser.userId}`));
        }
      }
    }
    await deleteFixtureLadderRoster(ladderId);
    await deleteDoc(doc(db, "ladders", ladderId));
    if (testUser?.userId) {
      await deleteDoc(doc(db, "users", testUser.userId, "notifications", `maestro-rating-open-${ladderId}`));
    }
  }
  for (const playerId of [PARTNER.userId, OPP1.userId]) {
    const teams = await getDocs(query(collection(db, "teams"), where("playerIds", "array-contains", playerId)));
    await Promise.all(teams.docs.map((d) => deleteDoc(d.ref)));
  }
  await deleteDoc(doc(db, "reports", REPORT_ID));
  if (testUser?.userId) {
    const user = (await getDoc(doc(db, "users", testUser.userId))).data() ?? {};
    await setDoc(
      doc(db, "users", testUser.userId),
      {
        conduct: (user.conduct?.history ?? []).some((entry) => entry?.reportId === REPORT_ID)
          ? planReportStrikes({
              report: {
                reportId: REPORT_ID,
                ladderId: MAESTRO_RATING_LADDER_ID,
                reason: "no_show",
                target: { type: "player", userIds: [testUser.userId], teamKey: null },
              },
              counts: [],
              users: [user],
              mode: "remove",
              now: new Date(),
            }).userUpdates[0].conduct
          : (user.conduct ?? {}),
        sportsmanship: {
          history: withoutMatches(user.sportsmanship?.history, "maestro-rating-"),
        },
      },
      { merge: true },
    );
  }
  await deleteFixtureUsers(FIXTURE_USERS.map((user) => user.userId));
};
