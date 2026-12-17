const mockDocs = new Map();

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => {
  const merge = (path, data) =>
    mockDocs.set(path, { ...mockDocs.get(path), ...data });
  return {
    collection: (_db, ...path) => ({ path: path.join("/") }),
    doc: (parent, ...path) => ({
      path: [parent?.path, ...path].filter(Boolean).join("/"),
    }),
    getDoc: async (ref) => ({
      exists: () => mockDocs.has(ref.path),
      data: () => mockDocs.get(ref.path),
    }),
    getDocs: async (ref) => ({
      docs: [...mockDocs]
        .filter(([path]) => path.startsWith(`${ref.path}/`))
        .map(([path, data]) => ({ ref: { path }, data: () => data })),
    }),
    setDoc: async (ref, data, options) =>
      options?.merge ? merge(ref.path, data) : mockDocs.set(ref.path, data),
    addDoc: async () => undefined,
    deleteDoc: async (ref) => mockDocs.delete(ref.path),
    deleteField: () => "__deleted__",
    query: (ref) => ref,
    where: () => ({}),
    writeBatch: () => {
      const writes = [];
      return {
        set: (ref, data) => writes.push(() => merge(ref.path, data)),
        update: (ref, data) => writes.push(() => merge(ref.path, data)),
        delete: (ref) => writes.push(() => mockDocs.delete(ref.path)),
        commit: async () => writes.forEach((write) => write()),
      };
    },
  };
});

import { COLLECTION_NAMES } from "@shared";
import { seedLadderPlayoffVideos } from "./seedLadderVideos";

const testUser = {
  userId: "test-user",
  firstName: "Test",
  lastName: "User",
  username: "tester",
};

beforeEach(() => mockDocs.clear());

it("posts videos on the user's played tie match, by its players, after each game", async () => {
  const { ladderId, matchId } = await seedLadderPlayoffVideos({ testUser });
  const match = mockDocs.get(`ladders/${ladderId}/ladderMatches/${matchId}`);
  const videos = [...mockDocs.entries()].filter(([path]) =>
    path.startsWith(`${COLLECTION_NAMES.gameVideos}/`),
  );
  expect(videos).toHaveLength(2);
  expect(match.participants).toContain(testUser.userId);

  videos.forEach(([path, video]) => {
    const game = match.games.find((g) => g.gameId === video.gameId);
    expect(path).toBe(
      `${COLLECTION_NAMES.gameVideos}/${video.gameId}_${video.postedBy.userId}`,
    );
    expect(game.result).toBeTruthy();
    expect(game.videoCount).toBe(1);
    expect(match.participants).toContain(video.postedBy.userId);
    expect(video.createdAt.getTime()).toBeGreaterThan(
      game.reportedAt.getTime(),
    );
    expect(video.createdAt.getTime()).toBeLessThan(Date.now());
    expect(video).toMatchObject({ competitionId: ladderId, matchId });
  });
  expect(videos.map(([, video]) => video.postedBy.userId)).toContain(
    testUser.userId,
  );
});
