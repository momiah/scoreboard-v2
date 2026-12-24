import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import moment from "moment";
import { db } from "../../services/firebase.config";
import { deleteFixtureUsers, writeFixtureUser } from "../fixtures/fixtureUsers";
import {
  COLLECTION_NAMES,
  COMPETITION_TYPES,
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  PAYOUT_STRUCTURE,
  buildLadderParticipant,
  ccImageEndpoint,
  createLadderMatchGames,
  notificationSchema,
  notificationTypes,
} from "@shared";
import { GAME_VIDEO_TYPE } from "@shared/types";
import { baselineProfileDetail, toPlayer } from "./seedRejectGameFlow";
import { MAESTRO_PO_LADDER_ID } from "./seedLadderPlayoffs";
import {
  PLAYOFF_MATCH_STAGE,
  legId,
  matchRef as playoffMatchRef,
  seedLadderPlayoffMatches,
} from "./seedLadderPlayoffMatches";

export const MAESTRO_VIDEOS_LADDER_ID = "maestro-videos-ladder";
export const MAESTRO_VIDEOS_LADDER_NAME = "Maestro Videos Ladder";
export const MAESTRO_VIDEOS_MATCH_ID = "maestro-videos-match";
export const MAESTRO_VIDEOS_OTHER_MATCH_ID = "maestro-videos-other-match";

const BEST_OF = 3;
const COURT = {
  courtId: "maestro-test-court",
  courtName: "Maestro Test Court",
  location: { city: "Test", country: "United Kingdom", countryCode: "GB" },
};

const fixture = (suffix, lastName) => ({
  userId: `maestro-videos-${suffix}`,
  firstName: "Maestro",
  lastName,
  username: `maestro_videos_${suffix}`,
});
const opponent = fixture("opponent", "Filmer");
const rivalOne = fixture("rival-1", "RivalOne");
const rivalTwo = fixture("rival-2", "RivalTwo");
export const MAESTRO_VIDEOS_FIXTURE_USER_IDS = [
  opponent,
  rivalOne,
  rivalTwo,
].map((user) => user.userId);

const matchRef = (matchId) =>
  doc(db, "ladders", MAESTRO_VIDEOS_LADDER_ID, "ladderMatches", matchId);

const notificationsRef = (userId) =>
  collection(db, "users", userId, "notifications");

const reportedGame = ({
  shell,
  winner,
  loser,
  reporter,
  reportedAt,
  matchDate,
  hasVideo,
}) => ({
  ...shell,
  team1: { player1: toPlayer(winner), player2: null, score: 21 },
  team2: { player1: toPlayer(loser), player2: null, score: 16 },
  gamescore: "21-16",
  date: matchDate,
  reportedAt,
  reportedTime: moment(reportedAt).format("HH:mm"),
  result: {
    winner: { team: "Team 1", players: [winner.userId], score: 21 },
    loser: { team: "Team 2", players: [loser.userId], score: 16 },
  },
  approvalStatus: "Pending",
  reporter: reporter.userId,
  numberOfApprovals: 0,
  numberOfDeclines: 0,
  approvers: [],
  ...(hasVideo ? { videoCount: 1 } : {}),
});

const gameVideoRecord = ({
  game,
  poster,
  createdAt,
  ladderId,
  ladderName,
  matchId,
}) => ({
  gameId: game.gameId,
  videoUrl: "",
  competitionId: ladderId,
  competitionName: ladderName,
  competitionType: COMPETITION_TYPES.LADDER,
  postedBy: {
    userId: poster.userId,
    firstName: poster.firstName ?? "",
    lastName: poster.lastName ?? "",
    username: poster.username ?? "",
    profileImage: poster.profileImage || ccImageEndpoint,
  },
  gamescore: game.gamescore,
  date: game.date,
  createdAt,
  likes: 0,
  likedBy: [],
  views: 0,
  commentCount: 0,
  teams: {
    team1: { player1: game.team1.player1 },
    team2: { player1: game.team2.player1 },
  },
  videoApproved: true,
  transcoded: false,
  videoType: GAME_VIDEO_TYPE.GAME,
  ...(matchId ? { matchId } : {}),
  playerIds: [game.team1.player1.userId, game.team2.player1.userId],
});

const writeVideo = (video) =>
  setDoc(
    doc(
      db,
      COLLECTION_NAMES.gameVideos,
      `${video.game.gameId}_${video.poster.userId}`,
    ),
    gameVideoRecord(video),
  );

const ladderVideos = (ladderId) =>
  getDocs(
    query(
      collection(db, COLLECTION_NAMES.gameVideos),
      where("competitionId", "==", ladderId),
    ),
  );

const deleteVideosOfLadder = async (ladderId) => {
  const videos = await ladderVideos(ladderId);
  await Promise.all(videos.docs.map((d) => deleteDoc(d.ref)));
};

// Seeded videos have no file. A video uploaded by a flow has one in R2, which
// only the deleteVideo callable can remove. The extra fields are what the
// deployed deleteVideo required before it read them from the video doc.
const deleteUploadedVideoFiles = (videos) =>
  Promise.all(
    videos.docs
      .filter((videoDoc) => videoDoc.data().videoUrl)
      .map((videoDoc) => {
        const video = videoDoc.data();
        return httpsCallable(
          getFunctions(),
          "deleteVideo",
        )({
          docId: videoDoc.id,
          videoUrl: video.videoUrl,
          gameId: video.gameId,
          competitionId: video.competitionId,
          competitionType: video.competitionType,
          requestingUserId: video.postedBy?.userId,
        }).catch((error) =>
          console.warn("[seedLadderVideos] deleteVideo failed:", error),
        );
      }),
  );

const deleteLadderVideosData = async (testUser) => {
  const [videos, matches, participants] = await Promise.all([
    ladderVideos(MAESTRO_VIDEOS_LADDER_ID),
    getDocs(
      collection(db, "ladders", MAESTRO_VIDEOS_LADDER_ID, "ladderMatches"),
    ),
    getDocs(
      collection(db, "ladders", MAESTRO_VIDEOS_LADDER_ID, "ladderParticipants"),
    ),
  ]);
  await deleteUploadedVideoFiles(videos);
  const notifications = testUser?.userId
    ? await Promise.all(
        ["data.ladderId", "data.competitionId"].map((field) =>
          getDocs(
            query(
              notificationsRef(testUser.userId),
              where(field, "==", MAESTRO_VIDEOS_LADDER_ID),
            ),
          ),
        ),
      )
    : [];
  await Promise.all(
    [videos, matches, participants, ...notifications].flatMap((snap) =>
      snap.docs.map((d) => deleteDoc(d.ref)),
    ),
  );
};

/**
 * A running singles ladder with two matches played today. The test user's
 * match has game 1 (the opponent's video) and game 2 (the test user's video)
 * reported; a match between two other players has game 1 reported with a
 * video. `withVideos: false` leaves every game without a video.
 * `withoutMatchIds` writes the videos and the "uploaded a video" notification
 * as production did before they carried the ladder match id.
 */
export const seedLadderVideos = async ({
  testUser,
  withVideos = true,
  withoutMatchIds = false,
}) => {
  if (!testUser?.userId) {
    throw new Error("seedLadderVideos: testUser with a userId is required");
  }
  await deleteLadderVideosData(testUser);
  await Promise.all(
    [opponent, rivalOne, rivalTwo].map((user) =>
      writeFixtureUser({ ...user, profileDetail: baselineProfileDetail(100) }),
    ),
  );

  const start = moment().subtract(2, "hours");
  const matchDate = start.format("DD-MM-YYYY");
  const at = (minutes) => start.clone().add(minutes, "minutes").toDate();

  await setDoc(doc(db, "ladders", MAESTRO_VIDEOS_LADDER_ID), {
    ladderId: MAESTRO_VIDEOS_LADDER_ID,
    name: MAESTRO_VIDEOS_LADDER_NAME,
    description:
      "Seeded by maestro/seeds/seedLadderVideos for Maestro E2E tests. Safe to ignore.",
    image: "",
    region: "Test",
    countryCode: "GB",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: "Mixed",
    courtIds: [],
    status: LADDER_STATUS.REGISTRATION_CLOSED,
    registrationOpensAt: moment().subtract(30, "days").toDate(),
    registrationClosesAt: moment().subtract(10, "days").toDate(),
    seasonStartsAt: moment().subtract(10, "days").toDate(),
    seasonStartedAt: moment().subtract(10, "days").toDate(),
    playoffStartsAt: moment().add(50, "days").toDate(),
    entryFee: 0,
    payoutStructure: PAYOUT_STRUCTURE.LINEAR,
    currencyType: "GBP",
    minRank: 0,
    maxPlayers: 4,
    participantCount: 4,
    prizesDistributed: false,
    createdBy: testUser.userId,
    createdAt: moment().subtract(30, "days").toDate(),
    updatedBy: testUser.userId,
    updatedAt: moment().subtract(10, "days").toDate(),
  });
  await Promise.all(
    [testUser, opponent, rivalOne, rivalTwo].map((user) =>
      setDoc(
        doc(
          db,
          "ladders",
          MAESTRO_VIDEOS_LADDER_ID,
          "ladderParticipants",
          user.userId,
        ),
        buildLadderParticipant(user),
      ),
    ),
  );

  const userShells = createLadderMatchGames(BEST_OF, MAESTRO_VIDEOS_MATCH_ID);
  const userGames = [
    reportedGame({
      shell: userShells[0],
      winner: opponent,
      loser: testUser,
      reporter: opponent,
      reportedAt: at(25),
      matchDate,
      hasVideo: withVideos,
    }),
    reportedGame({
      shell: userShells[1],
      winner: testUser,
      loser: opponent,
      reporter: opponent,
      reportedAt: at(50),
      matchDate,
      hasVideo: withVideos,
    }),
    userShells[2],
  ];
  const otherShells = createLadderMatchGames(
    BEST_OF,
    MAESTRO_VIDEOS_OTHER_MATCH_ID,
  );
  const otherGames = [
    reportedGame({
      shell: otherShells[0],
      winner: rivalOne,
      loser: rivalTwo,
      reporter: rivalOne,
      reportedAt: at(30),
      matchDate,
      hasVideo: withVideos,
    }),
    ...otherShells.slice(1),
  ];

  const acceptedMatch = ({ matchId, poster, accepter, games, startAt }) => ({
    ladderMatchId: matchId,
    court: COURT,
    bestOf: BEST_OF,
    matchDate,
    matchTime: { start: moment(startAt).format("HH:mm") },
    courtFee: 0,
    currencyType: "GBP",
    shuttleType: "Feather",
    participants: [poster.userId, accepter.userId],
    games,
    matchStatus: LADDER_MATCH_STATUS.ACCEPTED,
    createdBy: poster.userId,
    createdAt: moment().subtract(2, "days").toDate(),
    acceptedBy: accepter.userId,
    acceptedAt: moment().subtract(1, "days").toDate(),
    checkIn: {
      checkedInBy: [poster.userId, accepter.userId],
      checkedInAt: { [poster.userId]: startAt, [accepter.userId]: startAt },
      completed: true,
      completedAt: startAt,
    },
    ladderType: LADDER_TYPE.SINGLES,
    lastUpdated: at(50),
  });

  await Promise.all([
    setDoc(
      matchRef(MAESTRO_VIDEOS_MATCH_ID),
      acceptedMatch({
        matchId: MAESTRO_VIDEOS_MATCH_ID,
        poster: testUser,
        accepter: opponent,
        games: userGames,
        startAt: at(0),
      }),
    ),
    setDoc(
      matchRef(MAESTRO_VIDEOS_OTHER_MATCH_ID),
      acceptedMatch({
        matchId: MAESTRO_VIDEOS_OTHER_MATCH_ID,
        poster: rivalOne,
        accepter: rivalTwo,
        games: otherGames,
        startAt: at(5),
      }),
    ),
  ]);

  const userMatchId = withoutMatchIds ? undefined : MAESTRO_VIDEOS_MATCH_ID;
  const otherMatchId = withoutMatchIds
    ? undefined
    : MAESTRO_VIDEOS_OTHER_MATCH_ID;
  if (withVideos) {
    await Promise.all(
      [
        [userGames[0], opponent, at(35), userMatchId],
        [userGames[1], testUser, at(60), userMatchId],
        [otherGames[0], rivalTwo, at(70), otherMatchId],
      ].map(([game, poster, createdAt, matchId]) =>
        writeVideo({
          game,
          poster,
          createdAt,
          ladderId: MAESTRO_VIDEOS_LADDER_ID,
          ladderName: MAESTRO_VIDEOS_LADDER_NAME,
          matchId,
        }),
      ),
    );
  }

  const notify = (createdAt, notification) =>
    addDoc(notificationsRef(testUser.userId), {
      ...notificationSchema,
      createdAt,
      recipientId: testUser.userId,
      senderId: opponent.userId,
      ...notification,
    });
  await notify(moment().subtract(1, "days").toDate(), {
    message: `${opponent.firstName} ${opponent.lastName} accepted your ladder match at ${COURT.courtName}`,
    type: notificationTypes.INFORMATION.LADDER_MATCH_ACCEPTED.TYPE,
    data: {
      ladderId: MAESTRO_VIDEOS_LADDER_ID,
      matchId: MAESTRO_VIDEOS_MATCH_ID,
      ladderType: LADDER_TYPE.SINGLES,
    },
  });
  await Promise.all(
    userGames.slice(0, 2).map((game, index) =>
      notify(game.reportedAt, {
        message:
          index === 0
            ? `${opponent.firstName} ${opponent.lastName} has just reported a score in ${MAESTRO_VIDEOS_LADDER_NAME} ladder`
            : `${opponent.firstName} ${opponent.lastName} has just submitted result number ${index + 1} in ${MAESTRO_VIDEOS_LADDER_NAME} ladder`,
        type: notificationTypes.ACTION.ADD_GAME.LADDER,
        data: {
          ladderId: MAESTRO_VIDEOS_LADDER_ID,
          matchId: MAESTRO_VIDEOS_MATCH_ID,
          gameId: game.gameId,
        },
      }),
    ),
  );
  if (withVideos) {
    const game = userGames[0];
    await notify(at(35), {
      message: `${opponent.firstName} uploaded a video for your game in ${MAESTRO_VIDEOS_LADDER_NAME}`,
      type: notificationTypes.INFORMATION.GAME_VIDEO.TYPE,
      data: {
        gameId: game.gameId,
        competitionId: MAESTRO_VIDEOS_LADDER_ID,
        competitionType: COMPETITION_TYPES.LADDER,
        competitionName: MAESTRO_VIDEOS_LADDER_NAME,
        gamescore: game.gamescore,
        date: game.date,
        team1: { player1: game.team1.player1 },
        team2: { player1: game.team2.player1 },
        ...(userMatchId
          ? { ladderId: MAESTRO_VIDEOS_LADDER_ID, matchId: userMatchId }
          : {}),
      },
    });
  }

  return {
    ladderId: MAESTRO_VIDEOS_LADDER_ID,
    matchId: MAESTRO_VIDEOS_MATCH_ID,
    otherMatchId: MAESTRO_VIDEOS_OTHER_MATCH_ID,
    withVideos,
    expected: { ownGameVideoId: `${userGames[0].gameId}_${testUser.userId}` },
  };
};

const toDate = (value) => value?.toDate?.() ?? new Date(value);

/**
 * The playoff match seed at `leg1Complete` (the test user 4-2 up after match
 * 1 of their tie, played three days ago), with a video on match 1's first two
 * games: game 1 posted by the test user, game 2 by the opponent.
 */
export const seedLadderPlayoffVideos = async ({ testUser }) => {
  await deleteVideosOfLadder(MAESTRO_PO_LADDER_ID);
  const { ladderId, myTie } = await seedLadderPlayoffMatches({
    testUser,
    stage: PLAYOFF_MATCH_STAGE.LEG1_COMPLETE,
  });
  const matchId = legId({ tieId: myTie }, 1);
  const [matchSnap, ladderSnap] = await Promise.all([
    getDoc(playoffMatchRef(ladderId, matchId)),
    getDoc(doc(db, "ladders", ladderId)),
  ]);
  const match = matchSnap.data();
  const filmed = match.games.slice(0, 2).map((game, index) => {
    const testUserIsTeam1 = game.team1.player1.userId === testUser.userId;
    const opponentPlayer = testUserIsTeam1
      ? game.team2.player1
      : game.team1.player1;
    return {
      game,
      poster: index === 0 ? testUser : opponentPlayer,
      createdAt: new Date(toDate(game.reportedAt).getTime() + 15 * 60 * 1000),
    };
  });
  await Promise.all(
    filmed.map((video) =>
      writeVideo({
        ...video,
        ladderId,
        ladderName: ladderSnap.data().name,
        matchId,
      }),
    ),
  );
  await setDoc(
    playoffMatchRef(ladderId, matchId),
    {
      games: match.games.map((game, index) =>
        index < filmed.length ? { ...game, videoCount: 1 } : game,
      ),
    },
    { merge: true },
  );
  return { ladderId, tieId: myTie, matchId, videos: filmed.length };
};

export const cleanupLadderVideosTestData = async (testUser) => {
  await deleteLadderVideosData(testUser);
  await deleteVideosOfLadder(MAESTRO_PO_LADDER_ID);
  await deleteDoc(doc(db, "ladders", MAESTRO_VIDEOS_LADDER_ID));
  await deleteFixtureUsers(MAESTRO_VIDEOS_FIXTURE_USER_IDS);
  return { ladders: [MAESTRO_VIDEOS_LADDER_ID] };
};
