const mockDocs = new Map();
const mockQueryDocs = new Map();

jest.mock("../../services/firebase.config", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db, ...path) => ({ path: path.join("/") }),
  doc: (parent, ...path) => ({
    path: [parent?.path, ...path].filter(Boolean).join("/"),
  }),
  addDoc: async () => undefined,
  deleteDoc: async () => undefined,
  getDocs: async (ref) => ({ docs: mockQueryDocs.get(ref.path) ?? [] }),
  query: (ref) => ref,
  where: () => ({}),
  setDoc: async (ref, data) => mockDocs.set(ref.path, data),
}));

import { COLLECTION_NAMES } from "@shared";
import { GAME_VIDEO_TYPE } from "@shared/types";
import {
  MAESTRO_VIDEOS_LADDER_ID,
  MAESTRO_VIDEOS_MATCH_ID,
  MAESTRO_VIDEOS_OTHER_MATCH_ID,
  seedLadderVideos,
} from "./seedLadderVideos";

const testUser = {
  userId: "test-user",
  firstName: "Test",
  lastName: "User",
  username: "tester",
};

const matches = () =>
  [...mockDocs.entries()]
    .filter(([path]) =>
      path.startsWith(`ladders/${MAESTRO_VIDEOS_LADDER_ID}/ladderMatches/`),
    )
    .map(([, data]) => data);

const videos = () =>
  [...mockDocs.entries()].filter(([path]) =>
    path.startsWith(`${COLLECTION_NAMES.gameVideos}/`),
  );

beforeEach(() => {
  mockDocs.clear();
  mockQueryDocs.clear();
});

it("posts each video on a reported game, by one of its players, after it was reported", async () => {
  await seedLadderVideos({ testUser });
  const seeded = videos();
  expect(seeded).toHaveLength(3);

  seeded.forEach(([path, video]) => {
    expect(path).toBe(
      `${COLLECTION_NAMES.gameVideos}/${video.gameId}_${video.postedBy.userId}`,
    );
    const match = matches().find((m) =>
      m.games.some((g) => g.gameId === video.gameId),
    );
    expect(video.matchId).toBe(match.ladderMatchId);
    const game = match.games.find((g) => g.gameId === video.gameId);
    expect(game.result).toBeTruthy();
    expect(game.videoCount).toBe(1);
    expect(video.playerIds).toContain(video.postedBy.userId);
    expect(video.createdAt.getTime()).toBeGreaterThan(
      game.reportedAt.getTime(),
    );
    expect(video).toMatchObject({
      competitionId: MAESTRO_VIDEOS_LADDER_ID,
      videoApproved: true,
      videoType: GAME_VIDEO_TYPE.GAME,
    });
  });

  const videoGameIds = seeded.map(([, video]) => video.gameId).sort();
  expect(videoGameIds).toEqual([
    `${MAESTRO_VIDEOS_MATCH_ID}-g1`,
    `${MAESTRO_VIDEOS_MATCH_ID}-g2`,
    `${MAESTRO_VIDEOS_OTHER_MATCH_ID}-g1`,
  ]);
});

it("reports games inside their match, after it started", async () => {
  await seedLadderVideos({ testUser });
  matches().forEach((match) => {
    const startedAt = match.checkIn.completedAt.getTime();
    match.games
      .filter((game) => game.result)
      .forEach((game) => {
        expect(game.reportedAt.getTime()).toBeGreaterThan(startedAt);
        expect(game.reportedAt.getTime()).toBeLessThan(Date.now());
        expect(game.date).toBe(match.matchDate);
      });
  });
});

it("leaves every game without a video when seeded with none", async () => {
  await seedLadderVideos({ testUser, withVideos: false });
  expect(videos()).toHaveLength(0);
  matches()
    .flatMap((match) => match.games)
    .forEach((game) => expect(game.videoCount).toBeUndefined());
});

it("leaves the match id off videos written before they carried it", async () => {
  await seedLadderVideos({ testUser, withoutMatchIds: true });
  expect(videos()).toHaveLength(3);
  videos().forEach(([, video]) => expect(video.matchId).toBeUndefined());
});

it("names the test user's own video for game 1, for the upload flow", async () => {
  const result = await seedLadderVideos({ testUser });
  expect(result.expected.ownGameVideoId).toBe(
    `${MAESTRO_VIDEOS_MATCH_ID}-g1_${testUser.userId}`,
  );
});

it("removes a flow-uploaded video's R2 file through deleteVideo before re-seeding", async () => {
  const deleteVideo = jest.fn(() => Promise.resolve({ data: { success: true } }));
  require("firebase/functions").__callables.deleteVideo = deleteVideo;
  const videoDoc = (id, data) => ({ id, ref: { path: `gameVideos/${id}` }, data: () => data });
  mockQueryDocs.set(COLLECTION_NAMES.gameVideos, [
    videoDoc(`${MAESTRO_VIDEOS_MATCH_ID}-g1_${testUser.userId}`, {
      videoUrl: "https://cdn.example/games/x/y/1.mp4",
      gameId: `${MAESTRO_VIDEOS_MATCH_ID}-g1`,
      competitionId: MAESTRO_VIDEOS_LADDER_ID,
      competitionType: "ladder",
      postedBy: { userId: testUser.userId },
    }),
    videoDoc(`${MAESTRO_VIDEOS_MATCH_ID}-g2_opponent`, { videoUrl: "" }),
  ]);
  try {
    await seedLadderVideos({ testUser });
  } finally {
    delete require("firebase/functions").__callables.deleteVideo;
  }
  expect(deleteVideo).toHaveBeenCalledTimes(1);
  expect(deleteVideo).toHaveBeenCalledWith({
    docId: `${MAESTRO_VIDEOS_MATCH_ID}-g1_${testUser.userId}`,
    videoUrl: "https://cdn.example/games/x/y/1.mp4",
    gameId: `${MAESTRO_VIDEOS_MATCH_ID}-g1`,
    competitionId: MAESTRO_VIDEOS_LADDER_ID,
    competitionType: "ladder",
    requestingUserId: testUser.userId,
  });
});
