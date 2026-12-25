import { cleanupProLevel } from "./seedProLevel";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "../../services/firebase.config";
import { DISPUTES_COLLECTION } from "@shared";
import {
  MAESTRO_LADDER_ID,
  MAESTRO_GAME_ID,
  MAESTRO_OPPONENT_ID,
} from "./seedRejectGameFlow";
import {
  MAESTRO_D_LADDER_ID,
  MAESTRO_D_GAME_ID,
  MAESTRO_D_PARTNER_ID,
  MAESTRO_D_OPP1_ID,
  MAESTRO_D_OPP2_ID,
} from "./seedRejectGameFlowDoubles";
import {
  MAESTRO_AG_LADDER_ID,
  MAESTRO_AG_GAME_ID,
  MAESTRO_AG_OPPONENT_ID,
} from "./seedAddApproveGameFlow";
import {
  MAESTRO_AGD_LADDER_ID,
  MAESTRO_AGD_GAME_ID,
  MAESTRO_AGD_PARTNER_ID,
  MAESTRO_AGD_OPP1_ID,
  MAESTRO_AGD_OPP2_ID,
} from "./seedAddApproveGameFlowDoubles";
import {
  MAESTRO_HC_LADDER_IDS,
  MAESTRO_HC_ALL_COURT_IDS,
  MAESTRO_HC_FIXTURE_USER_IDS,
  deleteUserSubmittedCourts,
} from "./homeCourtFixtures";
import {
  MAESTRO_PO_LADDER_IDS,
  cleanupLadderPlayoffsTestData,
} from "./seedLadderPlayoffs";
import {
  MAESTRO_JOIN_LADDER_IDS,
  cleanupLadderJoinTestData,
} from "./seedLadderJoinFlow";
import { cleanupChatsTabTestData } from "./seedChatsTab";
import { cleanupPreRegistrationLaunch } from "./seedPreRegistrationLaunch";
import {
  MAESTRO_CL_LADDER_ID,
  cleanupCompetitionsLadderTestData,
} from "./seedCompetitionsLadder";
import { cleanupLadderSeasonStartTestData } from "./seedLadderSeasonStart";
import { cleanupLadderListFiltersTestData } from "./seedLadderListFilters";
import { cleanupLadderVideosTestData } from "./seedLadderVideos";
import { deleteFixtureUserSubcollections } from "./fixtureUserCleanup";
import { cleanupLadderEligibilityFixtures } from "./ladderEligibilityFixtures";
import { cleanupLadderInactivityTestData } from "./seedLadderInactivity";
import { MAESTRO_JOIN_FIXTURE_USER_IDS } from "./seedLadderJoinFlow";
import { MAESTRO_DISBAND_FIXTURE_USER_IDS } from "./seedTeamDisbandFlow";
import { MAESTRO_TEAM_FIXTURE_USER_IDS } from "./seedTeamFlow";
import { MAESTRO_CANCEL_OPPONENT_ID } from "./seedMatchCancellationFlow";
import { deleteReportsForLadder } from "./reportFixtures";
import {
  MAESTRO_TEAM_LADDER_ID,
  cleanupTeamFlowTestData,
} from "./seedTeamFlow";
import {
  MAESTRO_CANCEL_LADDER_ID,
  cleanupMatchCancellationTestData,
} from "./seedMatchCancellationFlow";
import {
  MAESTRO_DOUBLE_BOOKING_LADDER_ID,
  cleanupDoubleBookingTestData,
} from "./seedDoubleBookingFlow";
import {
  MAESTRO_DISBAND_LADDER_IDS,
  cleanupTeamDisbandTestData,
} from "./seedTeamDisbandFlow";

import { deletePrizeCashWaiting } from "./seedPrizeCashWaiting";

const MAESTRO_ID_PREFIX = "maestro-";

const LADDER_SUBCOLLECTIONS = [
  "entryPayments",
  "ladderMatches",
  "ladderParticipants",
  "ladderTeams",
  "ladderMembers",
];

const ALL_LADDER_IDS = [
  MAESTRO_LADDER_ID,
  MAESTRO_D_LADDER_ID,
  MAESTRO_AG_LADDER_ID,
  MAESTRO_AGD_LADDER_ID,
  ...MAESTRO_HC_LADDER_IDS,
];
const ALL_GAME_IDS = [
  MAESTRO_GAME_ID,
  MAESTRO_D_GAME_ID,
  MAESTRO_AG_GAME_ID,
  MAESTRO_AGD_GAME_ID,
];
const ALL_FIXTURE_USER_IDS = [
  MAESTRO_OPPONENT_ID,
  MAESTRO_D_PARTNER_ID,
  MAESTRO_D_OPP1_ID,
  MAESTRO_D_OPP2_ID,
  MAESTRO_AG_OPPONENT_ID,
  MAESTRO_AGD_PARTNER_ID,
  MAESTRO_AGD_OPP1_ID,
  MAESTRO_AGD_OPP2_ID,
  ...MAESTRO_HC_FIXTURE_USER_IDS,
];

const deleteAllDocs = async (colRef) => {
  const snap = await getDocs(colRef);
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

const deleteLadderTree = async (ladderId) => {
  await Promise.all(
    LADDER_SUBCOLLECTIONS.map((sub) =>
      deleteAllDocs(collection(db, "ladders", ladderId, sub)),
    ),
  );
  await deleteDoc(doc(db, "ladders", ladderId));
};

const deleteDisputesForGame = async (gameId) => {
  const snap = await getDocs(
    query(collection(db, DISPUTES_COLLECTION), where("gameId", "==", gameId)),
  );
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

export const cleanupLadderTestData = async ({
  testUser = null,
  ladderIds = ALL_LADDER_IDS,
  gameIds = ALL_GAME_IDS,
  fixtureUserIds = ALL_FIXTURE_USER_IDS,
  courtIds = MAESTRO_HC_ALL_COURT_IDS,
} = {}) => {
  await deleteFixtureUserSubcollections([
    ...fixtureUserIds,
    ...MAESTRO_JOIN_FIXTURE_USER_IDS,
    ...MAESTRO_DISBAND_FIXTURE_USER_IDS,
    ...MAESTRO_TEAM_FIXTURE_USER_IDS,
    MAESTRO_CANCEL_OPPONENT_ID,
  ]);
  await Promise.all([
    ...ladderIds.map((id) => deleteLadderTree(id)),
    ...gameIds.map((id) => deleteDisputesForGame(id)),
    ...fixtureUserIds.map((id) => deleteDoc(doc(db, "users", id))),
    ...courtIds.map((id) => deleteDoc(doc(db, "courts", id))),
  ]);
  const deletedCourts = await deleteUserSubmittedCourts(testUser);
  const playoffs = await cleanupLadderPlayoffsTestData();
  const preRegistrationLaunch = await cleanupPreRegistrationLaunch();
  const join = await cleanupLadderJoinTestData();
  await deletePrizeCashWaiting({ testUser });
  const seasonStart = await cleanupLadderSeasonStartTestData(testUser);
  const listFilters = await cleanupLadderListFiltersTestData();
  await cleanupLadderEligibilityFixtures({ testUser });
  const inactivity = await cleanupLadderInactivityTestData({ testUser });
  const disband = await cleanupTeamDisbandTestData();
  const cancellation = await cleanupMatchCancellationTestData();
  const doubleBooking = await cleanupDoubleBookingTestData();
  const teams = await cleanupTeamFlowTestData();
  const chats = await cleanupChatsTabTestData(testUser);
  const proLevel = await cleanupProLevel(testUser);
  const competitionsLadder = await cleanupCompetitionsLadderTestData();
  const videos = await cleanupLadderVideosTestData(testUser);

  const notificationLadderIds = [
    ...ladderIds,
    ...MAESTRO_PO_LADDER_IDS,
    ...MAESTRO_JOIN_LADDER_IDS,
    ...MAESTRO_DISBAND_LADDER_IDS,
    MAESTRO_CANCEL_LADDER_ID,
    MAESTRO_DOUBLE_BOOKING_LADDER_ID,
    MAESTRO_TEAM_LADDER_ID,
    MAESTRO_CL_LADDER_ID,
  ];
  await Promise.all(notificationLadderIds.map(deleteReportsForLadder));
  if (testUser?.userId) {
    const maestroLadder = (field) => [
      where(field, ">=", MAESTRO_ID_PREFIX),
      where(field, "<", `${MAESTRO_ID_PREFIX}\uf8ff`),
    ];
    const [notifications, chats] = await Promise.all([
      getDocs(
        query(
          collection(db, "users", testUser.userId, "notifications"),
          ...maestroLadder("data.ladderId"),
        ),
      ),
      getDocs(
        query(
          collection(db, "users", testUser.userId, "chats"),
          ...maestroLadder("ladderId"),
        ),
      ),
    ]);
    await Promise.all(
      [...notifications.docs, ...chats.docs].map((d) => deleteDoc(d.ref)),
    );
  }

  return {
    deletedLadders: ladderIds,
    deletedUsers: fixtureUserIds,
    deletedCourts: [...courtIds, ...deletedCourts],
    playoffs,
    join,
    preRegistrationLaunch,
    seasonStart,
    listFilters,
    inactivity,
    disband,
    cancellation,
    doubleBooking,
    teams,
    chats,
    proLevel,
    competitionsLadder,
    videos,
  };
};
