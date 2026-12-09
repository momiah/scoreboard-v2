const mockDocs = new Map();

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db, ...path) => ({ path: path.join("/") }),
  doc: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  deleteDoc: async () => undefined,
  getDocs: async () => ({ docs: [] }),
  query: (ref) => ref,
  where: () => ({}),
  setDoc: async (ref, data) => mockDocs.set(ref.path, data),
}));

import { LADDER_MATCH_STATUS } from "@shared";
import {
  getLadderScheduleTarget,
  summariseLadderForUser,
  findLadderStanding,
} from "../../helpers/ladderCompetitionEntry";
import {
  MAESTRO_CL_AWAITING_MATCH_ID,
  MAESTRO_CL_LADDER_ID,
  MAESTRO_CL_NEXT_MATCH_ID,
  seedCompetitionsLadder,
} from "./seedCompetitionsLadder";

const testUser = {
  userId: "test-user",
  firstName: "Test",
  lastName: "User",
  username: "tester",
};

const under = (sub) =>
  [...mockDocs.entries()]
    .filter(([path]) => path.startsWith(`ladders/${MAESTRO_CL_LADDER_ID}/${sub}/`))
    .map(([, data]) => data);

beforeEach(() => mockDocs.clear());

it("seeds a match awaiting the user's approval as the schedule target", async () => {
  const result = await seedCompetitionsLadder({ testUser });
  const matches = under("ladderMatches");
  expect(result.targetMatchId).toBe(MAESTRO_CL_AWAITING_MATCH_ID);
  expect(getLadderScheduleTarget(matches, testUser.userId)).toEqual({
    id: MAESTRO_CL_AWAITING_MATCH_ID,
    awaitingApproval: true,
  });
  const ladder = mockDocs.get(`ladders/${MAESTRO_CL_LADDER_ID}`);
  const summary = summariseLadderForUser(ladder, matches, testUser.userId);
  expect(summary.completedMatches).toBe(1);
  expect(summary.pendingApprovalCount).toBe(1);
});

it("plays the completed match through the shared approval path", async () => {
  await seedCompetitionsLadder({ testUser });
  const completed = under("ladderMatches").filter(
    (m) => m.matchStatus === LADDER_MATCH_STATUS.COMPLETED,
  );
  expect(completed).toHaveLength(1);
  const standing = findLadderStanding(
    { participants: under("ladderParticipants") },
    testUser.userId,
  );
  expect(standing?.rank).toBe(1);
  expect(standing?.wins).toBeGreaterThan(0);
});

it("targets the next match when nothing awaits approval", async () => {
  const result = await seedCompetitionsLadder({
    testUser,
    withAwaitingApproval: false,
  });
  expect(result.targetMatchId).toBe(MAESTRO_CL_NEXT_MATCH_ID);
  expect(
    getLadderScheduleTarget(under("ladderMatches"), testUser.userId)?.id,
  ).toBe(MAESTRO_CL_NEXT_MATCH_ID);
});
