const mockDocs = new Map();
const mockCourts = [
  {
    id: "court-verified",
    data: () => ({ verified: true, location: { latitude: 1, longitude: 2 } }),
  },
  {
    id: "court-no-coordinates",
    data: () => ({ verified: true, location: { latitude: null } }),
  },
  {
    id: "court-unverified",
    data: () => ({ verified: false, location: { latitude: 1, longitude: 2 } }),
  },
];

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db, ...path) => ({ path: path.join("/") }),
  doc: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  deleteDoc: async (ref) => mockDocs.delete(ref.path),
  getDocs: async (ref) => ({
    docs:
      ref.path === "courts"
        ? mockCourts
        : [...mockDocs.keys()]
            .filter((path) => path.startsWith(`${ref.path}/`))
            .map((path) => ({ ref: { path } })),
  }),
  query: (ref) => ref,
  where: () => ({}),
  setDoc: async (ref, data) => mockDocs.set(ref.path, data),
  writeBatch: () => {
    const writes = [];
    return {
      set: (ref, data) => writes.push(() => mockDocs.set(ref.path, data)),
      delete: (ref) => writes.push(() => mockDocs.delete(ref.path)),
      commit: async () => writes.forEach((write) => write()),
    };
  },
}));

import {
  getLadderEntrantsNeededToStart,
  getLadderLocation,
  getLadderName,
  getLadderSeasonStartStep,
  isFillUpLadder,
  isLadderSeasonStarted,
} from "@shared";
import {
  LADDER_LIST_STATUS,
  getLadderListStatus,
} from "../../helpers/ladderListFilters";
import {
  MAESTRO_LIST_FILTER_FILLING_UP_ID,
  MAESTRO_LIST_FILTER_IN_SEASON_ID,
  MAESTRO_LIST_FILTER_JOINED,
  MAESTRO_LIST_FILTER_TARGET,
  cleanupLadderListFiltersTestData,
  seedLadderListFilters,
} from "./seedLadderListFilters";

const testUser = { userId: "test-user" };
const ladder = (id) => mockDocs.get(`ladders/${id}`);
const joinedAt = (id) =>
  [...mockDocs.entries()]
    .filter(([path]) => path.startsWith(`ladders/${id}/ladderParticipants/`))
    .map(([, participant]) => participant.joinedAt.getTime());

beforeEach(() => mockDocs.clear());

describe("seedLadderListFilters", () => {
  it("seeds named, located fill-up ladders on verified courts with coordinates", async () => {
    await seedLadderListFilters({ testUser });

    for (const id of [
      MAESTRO_LIST_FILTER_IN_SEASON_ID,
      MAESTRO_LIST_FILTER_FILLING_UP_ID,
    ]) {
      expect(ladder(id).name).toBe(getLadderName(ladder(id)));
      expect(isFillUpLadder(ladder(id))).toBe(true);
      expect(ladder(id).courtIds).toEqual(["court-verified"]);
      expect(joinedAt(id)).toHaveLength(ladder(id).participantCount);
    }
    expect(getLadderLocation(ladder(MAESTRO_LIST_FILTER_IN_SEASON_ID))).toBe(
      "Copenhagen, DK",
    );
    expect(getLadderLocation(ladder(MAESTRO_LIST_FILTER_FILLING_UP_ID))).toBe(
      "Paris, FR",
    );
  });

  it("seeds an in-season ladder that filled at its target, everyone joined before it started", async () => {
    await seedLadderListFilters({ testUser });
    const inSeason = ladder(MAESTRO_LIST_FILTER_IN_SEASON_ID);

    expect(isLadderSeasonStarted(inSeason)).toBe(true);
    expect(getLadderListStatus(inSeason)).toBe(LADDER_LIST_STATUS.IN_SEASON);
    expect(
      getLadderSeasonStartStep(
        { ...inSeason, seasonStartedAt: undefined },
        inSeason.participantCount,
        Date.now(),
      ),
    ).toBe("start");
    expect(Math.max(...joinedAt(MAESTRO_LIST_FILTER_IN_SEASON_ID))).toBe(
      inSeason.seasonStartedAt.getTime(),
    );
    expect(inSeason.seasonStartsAt).toEqual(inSeason.seasonStartedAt);
  });

  it("seeds a ladder still filling up, short of its target", async () => {
    await seedLadderListFilters({ testUser });
    const waiting = ladder(MAESTRO_LIST_FILTER_FILLING_UP_ID);

    expect(getLadderListStatus(waiting)).toBe(LADDER_LIST_STATUS.FILLING_UP);
    expect(waiting.participantCount).toBe(MAESTRO_LIST_FILTER_JOINED);
    expect(
      getLadderEntrantsNeededToStart(waiting.participantCount, waiting),
    ).toBe(MAESTRO_LIST_FILTER_TARGET - MAESTRO_LIST_FILTER_JOINED);
    expect(Math.max(...joinedAt(MAESTRO_LIST_FILTER_FILLING_UP_ID))).toBeLessThanOrEqual(
      Date.now(),
    );
  });

  it("cleanup removes the ladders, their participants and the fixture users", async () => {
    await seedLadderListFilters({ testUser });
    await cleanupLadderListFiltersTestData();

    expect([...mockDocs.keys()]).toEqual([]);
  });
});
