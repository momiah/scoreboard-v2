const mockDocs = new Map();

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  doc: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  getDoc: async (ref) => ({ data: () => mockDocs.get(ref.path) }),
  getDocs: async (ref) => {
    const docs = [...mockDocs.entries()]
      .filter(([path]) => path.startsWith(`${ref.path}/`) && !path.slice(ref.path.length + 1).includes("/"))
      .filter(([, data]) => !ref.payerId || data.payerId === ref.payerId)
      .map(([path, data]) => ({ ref: { path }, data: () => data }));
    return { docs, empty: docs.length === 0, size: docs.length };
  },
  query: (ref, filter) => ({ ...ref, ...filter }),
  where: (_field, _op, value) => ({ payerId: value }),
  setDoc: async (ref, data) => mockDocs.set(ref.path, data),
  deleteDoc: async (ref) => mockDocs.delete(ref.path),
}));
jest.mock("./homeCourtFixtures", () => ({
  seedFixtureUser: async (user) => mockDocs.set(`users/${user.userId}`, user),
  resetHomeCourtNotifications: async () => undefined,
}));

import {
  LADDER_ENTRY_CARDS_COLLECTION,
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
} from "@shared";
import { seedEntryCardUsedByOther } from "./seedEntryCardUsedByOther";
import {
  MAESTRO_JOIN_OTHER_ID,
  MAESTRO_JOIN_SINGLES_LADDER_ID,
} from "./seedLadderJoinFlow";

const testUser = { userId: "test-user" };
const ladder = `ladders/${MAESTRO_JOIN_SINGLES_LADDER_ID}`;
const paymentPath = (userId) => `${ladder}/${LADDER_ENTRY_PAYMENTS_COLLECTION}/${userId}`;
const cardPath = `${ladder}/${LADDER_ENTRY_CARDS_COLLECTION}/card_fingerprint`;

const paidEntry = () => {
  mockDocs.set(paymentPath(testUser.userId), {
    entrantKey: testUser.userId,
    payerId: testUser.userId,
    playerIds: [testUser.userId],
    status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
    paymentIntentId: "pi_test",
    total: 22,
  });
  mockDocs.set(cardPath, {
    payerId: testUser.userId,
    entrantKey: testUser.userId,
    paymentIntentId: "pi_test",
  });
  mockDocs.set(`${ladder}/ladderParticipants/${testUser.userId}`, { userId: testUser.userId });
};

beforeEach(() => mockDocs.clear());

describe("seedEntryCardUsedByOther", () => {
  it("hands the user's paid entry and its card to the other player, leaving the user free to join", async () => {
    paidEntry();
    await seedEntryCardUsedByOther({ testUser });

    expect(mockDocs.get(paymentPath(MAESTRO_JOIN_OTHER_ID))).toMatchObject({
      entrantKey: MAESTRO_JOIN_OTHER_ID,
      payerId: MAESTRO_JOIN_OTHER_ID,
      playerIds: [MAESTRO_JOIN_OTHER_ID],
      status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
      paymentIntentId: "pi_test",
    });
    expect(mockDocs.get(cardPath)).toMatchObject({
      payerId: MAESTRO_JOIN_OTHER_ID,
      entrantKey: MAESTRO_JOIN_OTHER_ID,
      paymentIntentId: "pi_test",
    });
    expect(mockDocs.has(`${ladder}/ladderParticipants/${MAESTRO_JOIN_OTHER_ID}`)).toBe(true);
    expect(mockDocs.has(paymentPath(testUser.userId))).toBe(false);
    expect(mockDocs.has(`${ladder}/ladderParticipants/${testUser.userId}`)).toBe(false);
  });

  it("refuses until the user has paid, so the flow can't pass without a real card", async () => {
    await expect(seedEntryCardUsedByOther({ testUser })).rejects.toThrow("pay for the test user's entry first");
    paidEntry();
    mockDocs.delete(cardPath);
    await expect(seedEntryCardUsedByOther({ testUser })).rejects.toThrow("card was not recorded");
  });
});
