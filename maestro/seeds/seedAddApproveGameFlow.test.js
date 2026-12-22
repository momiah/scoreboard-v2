const mockDocs = new Map();

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db, ...path) => ({ path: path.join("/") }),
  doc: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  addDoc: async () => undefined,
  deleteDoc: async () => undefined,
  getDocs: async () => ({ docs: [] }),
  query: (ref) => ref,
  where: () => ({}),
  setDoc: async (ref, data) => mockDocs.set(ref.path, data),
}));
jest.mock("../fixtures/fixtureUsers", () => ({
  writeFixtureUser: async (user) => mockDocs.set(`users/${user.userId}`, user),
}));

import {
  LADDER_FAMILIARITY_FULL_CP_MEETINGS,
  LADDER_MATCH_STATUS,
  getLadderFamiliarityCpShare,
} from "@shared";
import {
  MAESTRO_AG_LADDER_ID,
  MAESTRO_AG_MATCH_ID,
  MAESTRO_AG_OPPONENT_ID,
  seedAddApproveGameFlow,
} from "./seedAddApproveGameFlow";

const testUser = {
  userId: "test-user",
  firstName: "Test",
  lastName: "User",
  username: "tester",
};

const ladderPath = `ladders/${MAESTRO_AG_LADDER_ID}`;
const matches = () =>
  [...mockDocs.entries()]
    .filter(([path]) => path.startsWith(`${ladderPath}/ladderMatches/`))
    .map(([, data]) => data);
const participant = (userId) =>
  mockDocs.get(`${ladderPath}/ladderParticipants/${userId}`);

beforeEach(() => mockDocs.clear());

describe("seedAddApproveGameFlow with earlier meetings", () => {
  const seed = () =>
    seedAddApproveGameFlow({
      testUser,
      withReportedGame: true,
      priorMeetings: LADDER_FAMILIARITY_FULL_CP_MEETINGS,
    });

  it("plays each earlier meeting out to a completed match, one a day, before today", async () => {
    await seed();
    const prior = matches()
      .filter((match) => match.ladderMatchId !== MAESTRO_AG_MATCH_ID)
      .sort((a, b) => a.meetingNumber - b.meetingNumber);
    expect(prior.map((match) => match.meetingNumber)).toEqual(
      Array.from({ length: LADDER_FAMILIARITY_FULL_CP_MEETINGS }, (_, i) => i + 1),
    );
    prior.forEach((match) => {
      expect(match.matchStatus).toBe(LADDER_MATCH_STATUS.COMPLETED);
      expect(match.completedAt.getTime()).toBeLessThan(Date.now());
      const approved = match.games.filter((g) => g.approvalStatus === "approved");
      expect(approved.length).toBeGreaterThan(0);
      approved.forEach((game) => {
        expect(game.cpBreakdown[testUser.userId].finalXp).toBeGreaterThan(0);
      });
    });
    const times = prior.map((match) => match.completedAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const ladder = mockDocs.get(ladderPath);
    expect(ladder.seasonStartedAt.getTime()).toBeLessThan(
      Math.min(...prior.map((match) => match.createdAt.getTime())),
    );
  });

  it("leaves both players counting the same meetings, with the stats those games earned", async () => {
    await seed();
    const user = participant(testUser.userId);
    const opponent = participant(MAESTRO_AG_OPPONENT_ID);
    expect(user.opponentMeetings).toEqual({
      [MAESTRO_AG_OPPONENT_ID]: LADDER_FAMILIARITY_FULL_CP_MEETINGS,
    });
    expect(opponent.opponentMeetings).toEqual({
      [testUser.userId]: LADDER_FAMILIARITY_FULL_CP_MEETINGS,
    });
    const priorCp = matches()
      .filter((match) => match.ladderMatchId !== MAESTRO_AG_MATCH_ID)
      .flatMap((match) => match.games)
      .filter((game) => game.cpBreakdown)
      .reduce((sum, game) => sum + game.cpBreakdown[testUser.userId].finalXp, 0);
    expect(user.competitionXP).toBe(priorCp);
    expect(user.numberOfWins).toBeGreaterThan(0);
  });

  it("leaves the reported game's match uncounted, so approving it is the first reduced meeting", async () => {
    await seed();
    const main = matches().find((m) => m.ladderMatchId === MAESTRO_AG_MATCH_ID);
    expect(main.meetingNumber).toBeUndefined();
    expect(main.matchStatus).toBe(LADDER_MATCH_STATUS.ACCEPTED);
    expect(getLadderFamiliarityCpShare(LADDER_FAMILIARITY_FULL_CP_MEETINGS + 1)).toBeLessThan(1);
  });

  it("seeds no earlier meetings by default", async () => {
    await seedAddApproveGameFlow({ testUser, withReportedGame: true });
    expect(matches().map((match) => match.ladderMatchId)).toEqual([MAESTRO_AG_MATCH_ID]);
    expect(participant(testUser.userId).opponentMeetings).toBeUndefined();
  });
});
