import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "../../services/firebase.config";
import { buildFixtureUser } from "../fixtures/fixtureUsers";
import {
  GENDER_TYPE,
  LADDER_MIN_ENTRANTS_TO_START,
  LADDER_STATUS,
  LADDER_TYPE,
  PAYOUT_STRUCTURE,
  buildLadderParticipant,
  deriveLadderDates,
  deriveLadderSeasonDates,
  getLadderName,
} from "@shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_LIMIT = 450;

export const MAESTRO_LIST_FILTER_IN_SEASON_ID = "maestro-list-filter-in-season";
export const MAESTRO_LIST_FILTER_FILLING_UP_ID =
  "maestro-list-filter-filling-up";
export const MAESTRO_LIST_FILTER_LADDER_IDS = [
  MAESTRO_LIST_FILTER_IN_SEASON_ID,
  MAESTRO_LIST_FILTER_FILLING_UP_ID,
];

/** The waiting ladder's start target and how many have joined it. */
export const MAESTRO_LIST_FILTER_TARGET = 256;
export const MAESTRO_LIST_FILTER_JOINED = 40;

const LOCATIONS = {
  [MAESTRO_LIST_FILTER_IN_SEASON_ID]: {
    city: "Copenhagen",
    region: "Copenhagen",
    countryCode: "DK",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: GENDER_TYPE.MENS,
  },
  [MAESTRO_LIST_FILTER_FILLING_UP_ID]: {
    city: "Paris",
    region: "Île-de-France",
    countryCode: "FR",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: GENDER_TYPE.WOMENS,
  },
};

const entrantId = (n) =>
  `maestro-list-filter-entrant-${String(n).padStart(3, "0")}`;

/** Enough fixture players for the in-season ladder; the waiting one uses the first few. */
export const maestroListFilterFixtureUserIds = () =>
  Array.from({ length: LADDER_MIN_ENTRANTS_TO_START }, (_, i) =>
    entrantId(i + 1),
  );

const daysAgo = (now, days) => new Date(now.getTime() - days * DAY_MS);

const commitInBatches = async (writes) => {
  for (let start = 0; start < writes.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db);
    writes.slice(start, start + BATCH_LIMIT).forEach((write) => write(batch));
    await batch.commit();
  }
};

const deleteParticipants = async (ladderId) => {
  const snap = await getDocs(
    collection(db, "ladders", ladderId, "ladderParticipants"),
  );
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

const fetchVerifiedCourtIds = async (countryCode) => {
  const snapshot = await getDocs(
    query(
      collection(db, "courts"),
      where("location.countryCode", "==", countryCode),
    ),
  );
  return snapshot.docs
    .filter((courtDoc) => {
      const court = courtDoc.data();
      return (
        court.verified === true &&
        typeof court.location?.latitude === "number" &&
        typeof court.location?.longitude === "number"
      );
    })
    .map((courtDoc) => courtDoc.id);
};

/**
 * Two free fill-up ladders as processLadderPhases leaves them: one in
 * Copenhagen that reached LADDER_MIN_ENTRANTS_TO_START two days ago, so its
 * season dates count from then, and a women's one in Paris still waiting for
 * MAESTRO_LIST_FILTER_TARGET players.
 */
export const ladderListFilterStates = (now) => {
  const startedAt = daysAgo(now, 2);
  const waitingOpensAt = daysAgo(now, 9);
  return {
    [MAESTRO_LIST_FILTER_IN_SEASON_ID]: {
      registrationOpensAt: daysAgo(now, 12),
      ...deriveLadderSeasonDates(startedAt),
      status: LADDER_STATUS.REGISTRATION_OPEN,
      startAtEntrants: LADDER_MIN_ENTRANTS_TO_START,
      seasonStartedAt: startedAt,
      participantCount: LADDER_MIN_ENTRANTS_TO_START,
    },
    [MAESTRO_LIST_FILTER_FILLING_UP_ID]: {
      registrationOpensAt: waitingOpensAt,
      ...deriveLadderDates(waitingOpensAt),
      status: LADDER_STATUS.REGISTRATION_OPEN,
      startAtEntrants: MAESTRO_LIST_FILTER_TARGET,
      participantCount: MAESTRO_LIST_FILTER_JOINED,
    },
  };
};

export const seedLadderListFilters = async ({ testUser }) => {
  if (!testUser?.userId) {
    throw new Error("seedLadderListFilters: testUser with a userId is required");
  }
  const now = new Date();
  const states = ladderListFilterStates(now);
  const fixtureUsers = maestroListFilterFixtureUserIds().map((userId, index) =>
    buildFixtureUser({
      userId,
      firstName: `L${String(index + 1).padStart(3, "0")}`,
      lastName: "Seed",
      username: `list_filter_${String(index + 1).padStart(3, "0")}`,
    }),
  );

  await Promise.all(MAESTRO_LIST_FILTER_LADDER_IDS.map(deleteParticipants));

  for (const ladderId of MAESTRO_LIST_FILTER_LADDER_IDS) {
    const location = LOCATIONS[ladderId];
    const state = states[ladderId];
    await setDoc(doc(db, "ladders", ladderId), {
      ladderId,
      name: getLadderName(location),
      description:
        "Seeded by maestro/seeds/seedLadderListFilters for Maestro E2E tests. Safe to ignore.",
      image: "",
      ...location,
      courtIds: await fetchVerifiedCourtIds(location.countryCode),
      entryFee: 0,
      payoutStructure: PAYOUT_STRUCTURE.LINEAR,
      currencyType: "GBP",
      minRank: 0,
      maxPlayers: 2048,
      prizesDistributed: false,
      createdBy: testUser.userId,
      createdAt: state.registrationOpensAt,
      updatedBy: testUser.userId,
      updatedAt: now,
      ...state,
    });
  }

  const joinWrites = MAESTRO_LIST_FILTER_LADDER_IDS.flatMap((ladderId) => {
    const state = states[ladderId];
    const span =
      (state.seasonStartedAt ?? now).getTime() -
      state.registrationOpensAt.getTime();
    const step = span / state.participantCount;
    return fixtureUsers.slice(0, state.participantCount).map(
      (user, index) => (batch) =>
        batch.set(
          doc(db, "ladders", ladderId, "ladderParticipants", user.userId),
          {
            ...buildLadderParticipant(user),
            joinedAt: new Date(
              state.registrationOpensAt.getTime() + (index + 1) * step,
            ),
          },
        ),
    );
  });
  await commitInBatches([
    ...fixtureUsers.map(
      (user) => (batch) => batch.set(doc(db, "users", user.userId), user),
    ),
    ...joinWrites,
  ]);

  return { ladderIds: MAESTRO_LIST_FILTER_LADDER_IDS };
};

export const cleanupLadderListFiltersTestData = async () => {
  await Promise.all(MAESTRO_LIST_FILTER_LADDER_IDS.map(deleteParticipants));
  await Promise.all(
    MAESTRO_LIST_FILTER_LADDER_IDS.map((id) =>
      deleteDoc(doc(db, "ladders", id)),
    ),
  );
  await commitInBatches(
    maestroListFilterFixtureUserIds().map(
      (userId) => (batch) => batch.delete(doc(db, "users", userId)),
    ),
  );
  return { ladders: MAESTRO_LIST_FILTER_LADDER_IDS };
};
