const PUBLIC_URL = "https://cdn.example";

jest.mock("firebase-functions/params", () => ({
  defineSecret: (name: string) => ({
    value: () => (name === "R2_PUBLIC_URL" ? "https://cdn.example" : name),
  }),
}));

const mockS3Sent: { name: string; input: Record<string, unknown> }[] = [];
jest.mock("@aws-sdk/client-s3", () => {
  const command = (name: string) =>
    class {
      name = name;
      constructor(public input: Record<string, unknown>) {}
    };
  return {
    S3Client: class {
      send = async (cmd: { name: string; input: Record<string, unknown> }) => {
        mockS3Sent.push(cmd);
        return { Contents: [] };
      };
    },
    PutObjectCommand: command("Put"),
    DeleteObjectCommand: command("Delete"),
    ListObjectsV2Command: command("List"),
    GetObjectCommand: command("Get"),
  };
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: async (_client: unknown, cmd: { input: unknown }) =>
    JSON.stringify(cmd.input),
}));

const docs: Record<string, Record<string, unknown> | undefined> = {};
const writes: string[] = [];
const updates: Record<string, Record<string, unknown>> = {};
jest.mock("firebase-admin", () => {
  const docRef = (path: string) => ({
    get: async () => ({ exists: Boolean(docs[path]), data: () => docs[path] }),
    set: async () => void writes.push(`set ${path}`),
    update: async (data: Record<string, unknown>) => {
      writes.push(`update ${path}`);
      updates[path] = data;
    },
    delete: async () => void writes.push(`delete ${path}`),
    collection: (sub: string) => collection(`${path}/${sub}`),
  });
  const collection = (name: string) => ({
    doc: (id: string) => docRef(`${name}/${id}`),
    where: () => ({ get: async () => ({ docs: [], size: 0 }) }),
    limit: () => ({ get: async () => ({ empty: true, docs: [] }) }),
  });
  const firestore = Object.assign(() => ({ collection }), {
    FieldValue: { serverTimestamp: () => "now" },
  });
  return { firestore };
});

const RUNTIME_SA = "123-compute@developer.gserviceaccount.com";
const mockTokens: Record<string, { email: string; email_verified: boolean }> = {
  "runtime-token": { email: RUNTIME_SA, email_verified: true },
  "outsider-token": { email: "evil@other.iam.gserviceaccount.com", email_verified: true },
};
jest.mock("google-auth-library", () => ({
  GoogleAuth: class {
    getCredentials = async () => ({ client_email: RUNTIME_SA });
    getIdTokenClient = async () => ({ request: async () => undefined });
  },
  OAuth2Client: class {
    verifyIdToken = async ({ idToken }: { idToken: string }) => {
      const payload = mockTokens[idToken];
      if (!payload) throw new Error("Wrong number of segments");
      return { getPayload: () => payload };
    };
  },
}));

const mockSendNotification = jest.fn();
jest.mock("./helpers/sendNotification", () => ({
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
}));
jest.mock("./helpers/buildNotification", () => ({
  buildNotification: async () => ({}),
}));

import { broadcastNotification } from "./broadcastNotification";
import { deleteVideo } from "./deleteVideo";
import {
  checkR2VideoExists,
  generateR2UploadUrl,
  updateGameVideoUrl,
} from "./videoFunctions";
import { isTrustedTranscodeCaller } from "./helpers/transcodeCaller";

type Runnable = { run: (request: unknown) => Promise<unknown> };
const run = (fn: unknown, uid: string | null, data: unknown) =>
  (fn as Runnable).run({ auth: uid ? { uid } : undefined, data });

beforeEach(() => {
  jest.clearAllMocks();
  mockS3Sent.length = 0;
  writes.length = 0;
  for (const key of Object.keys(updates)) delete updates[key];
  for (const key of Object.keys(docs)) delete docs[key];
});

describe("broadcastNotification", () => {
  const payload = { title: "Hi", message: "Hello" };

  it("refuses signed-out callers", async () => {
    await expect(
      run(broadcastNotification, null, { payload }),
    ).rejects.toMatchObject({ code: "unauthenticated" });
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it("refuses players who aren't staff", async () => {
    await expect(
      run(broadcastNotification, "player-1", { payload, testUserId: "x" }),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it("lets staff send a test", async () => {
    docs["userRoles/admin-1"] = { role: "admin" };
    await run(broadcastNotification, "admin-1", { payload, testUserId: "u" });
    expect(mockSendNotification).toHaveBeenCalledTimes(1);
  });
});

describe("deleteVideo", () => {
  beforeEach(() => {
    docs["gameVideos/v1"] = {
      postedBy: { userId: "owner-1" },
      videoUrl: `${PUBLIC_URL}/games/league-1/g1/1_compressed.mp4`,
      gameId: "g1",
      competitionId: "league-1",
      competitionType: "league",
    };
  });

  it("refuses signed-out callers", async () => {
    await expect(run(deleteVideo, null, { docId: "v1" })).rejects.toMatchObject(
      { code: "unauthenticated" },
    );
  });

  it("ignores a requestingUserId naming the owner", async () => {
    await expect(
      run(deleteVideo, "intruder", {
        docId: "v1",
        requestingUserId: "owner-1",
      }),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(writes).toEqual([]);
    expect(mockS3Sent).toEqual([]);
  });

  it("deletes only the stored video's files, whatever videoUrl is sent", async () => {
    await run(deleteVideo, "owner-1", {
      docId: "v1",
      videoUrl: `${PUBLIC_URL}/games/someone-else/x/9.mp4`,
    });
    expect(mockS3Sent.map((cmd) => cmd.input.Key)).toEqual([
      "games/league-1/g1/1.mp4",
      "games/league-1/g1/1_compressed.mp4",
    ]);
    expect(writes).toContain("delete gameVideos/v1");
  });

  it("decrements the ladder match's game, not a league", async () => {
    docs["gameVideos/v2"] = {
      postedBy: { userId: "owner-1" },
      videoUrl: "",
      gameId: "m1-g1",
      competitionId: "ladder-1",
      competitionType: "ladder",
      matchId: "m1",
      videoType: "game",
    };
    docs["ladders/ladder-1/ladderMatches/m1"] = {
      games: [
        { gameId: "m1-g1", videoCount: 2, gamescore: "21-10" },
        { gameId: "m1-g2", videoCount: 1 },
      ],
    };
    await expect(run(deleteVideo, "owner-1", { docId: "v2" })).resolves.toEqual(
      { success: true },
    );
    expect(writes).toEqual([
      "delete gameVideos/v2",
      "update ladders/ladder-1/ladderMatches/m1",
    ]);
    expect(updates["ladders/ladder-1/ladderMatches/m1"]).toEqual({
      games: [
        { gameId: "m1-g1", videoCount: 1, gamescore: "21-10" },
        { gameId: "m1-g2", videoCount: 1 },
      ],
    });
    expect(mockS3Sent).toEqual([]);
  });

  it("leaves the game alone for dispute evidence", async () => {
    docs["gameVideos/d1"] = {
      postedBy: { userId: "owner-1" },
      videoUrl: `${PUBLIC_URL}/disputes/ladder-1/d1/5.mp4`,
      gameId: "m1-g1",
      competitionId: "ladder-1",
      competitionType: "ladder",
      matchId: "m1",
      videoType: "dispute",
    };
    docs["ladders/ladder-1/ladderMatches/m1"] = {
      games: [{ gameId: "m1-g1", videoCount: 1 }],
    };
    await run(deleteVideo, "owner-1", { docId: "d1" });
    expect(writes).toEqual(["delete gameVideos/d1"]);
  });

  it("succeeds when the game's match no longer exists", async () => {
    docs["gameVideos/v3"] = {
      postedBy: { userId: "owner-1" },
      videoUrl: "",
      gameId: "m9-g1",
      competitionId: "ladder-1",
      competitionType: "ladder",
      matchId: "m9",
    };
    await expect(run(deleteVideo, "owner-1", { docId: "v3" })).resolves.toEqual(
      { success: true },
    );
    expect(writes).toEqual(["delete gameVideos/v3"]);
  });

  it("lets staff remove a video", async () => {
    docs["userRoles/mod-1"] = { role: "moderator" };
    await run(deleteVideo, "mod-1", { docId: "v1" });
    expect(writes).toContain("delete gameVideos/v1");
  });
});

describe("generateR2UploadUrl", () => {
  it("refuses signed-out callers", async () => {
    await expect(
      run(generateR2UploadUrl, null, { competitionId: "c", gameId: "g" }),
    ).rejects.toMatchObject({ code: "unauthenticated" });
  });

  it("always signs for video/mp4 inside the game's folder", async () => {
    const result = (await run(generateR2UploadUrl, "u1", {
      competitionId: "c",
      gameId: "g",
      fileType: "text/html",
    })) as { uploadUrl: string; key: string };
    expect(JSON.parse(result.uploadUrl).ContentType).toBe("video/mp4");
    expect(result.key).toMatch(/^games\/c\/g\/\d+\.mp4$/);
  });

  it("rejects ids that would leave the game's folder", async () => {
    await expect(
      run(generateR2UploadUrl, "u1", { competitionId: "c/../x", gameId: "g" }),
    ).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("updateGameVideoUrl", () => {
  const payload = (overrides: Record<string, unknown> = {}) => ({
    gameId: "g1",
    competitionId: "league-1",
    competitionName: "League",
    competitionType: "league",
    videoUrl: `${PUBLIC_URL}/games/league-1/g1/123.mp4`,
    gamescore: "21-10",
    date: "01-01-2026",
    postedBy: { userId: "u1", firstName: "Ann" },
    teams: { team1: {}, team2: {} },
    ...overrides,
  });

  it("refuses signed-out callers", async () => {
    await expect(run(updateGameVideoUrl, null, payload())).rejects.toMatchObject(
      { code: "unauthenticated" },
    );
  });

  it("refuses posting as another player", async () => {
    await expect(
      run(updateGameVideoUrl, "intruder", payload()),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(writes).toEqual([]);
  });

  it("refuses a video URL outside the game's folder", async () => {
    await expect(
      run(
        updateGameVideoUrl,
        "u1",
        payload({ videoUrl: `${PUBLIC_URL}/games/other/g9/1.mp4` }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    expect(writes).toEqual([]);
  });

  it("refuses overwriting another player's dispute video", async () => {
    docs["gameVideos/d1"] = { postedBy: { userId: "owner-1" } };
    await expect(
      run(
        updateGameVideoUrl,
        "u1",
        payload({
          videoType: "dispute",
          videoId: "d1",
          videoUrl: `${PUBLIC_URL}/disputes/league-1/d1/5.mp4`,
        }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect(writes).toEqual([]);
  });

  it("bumps a ladder game on its match doc", async () => {
    docs["ladders/ladder-1/ladderMatches/m1"] = {
      games: [{ gameId: "m1-g1" }, { gameId: "m1-g2", videoCount: 1 }],
    };
    await run(
      updateGameVideoUrl,
      "u1",
      payload({
        gameId: "m1-g1",
        competitionId: "ladder-1",
        competitionType: "ladder",
        matchId: "m1",
        videoUrl: `${PUBLIC_URL}/games/ladder-1/m1-g1/7.mp4`,
      }),
    );
    expect(updates["ladders/ladder-1/ladderMatches/m1"]).toEqual({
      games: [
        { gameId: "m1-g1", videoCount: 1 },
        { gameId: "m1-g2", videoCount: 1 },
      ],
    });
    expect(writes).toContain("set gameVideos/m1-g1_u1");
  });

  it("refuses a ladder video without its match", async () => {
    await expect(
      run(
        updateGameVideoUrl,
        "u1",
        payload({
          competitionId: "ladder-1",
          competitionType: "ladder",
          videoUrl: `${PUBLIC_URL}/games/ladder-1/g1/7.mp4`,
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    expect(writes).toEqual([]);
  });

  it("attaches the player's own upload", async () => {
    docs["leagues/league-1"] = { games: [{ gameId: "g1" }] };
    await run(updateGameVideoUrl, "u1", payload());
    expect(writes).toContain("set gameVideos/g1_u1");
  });
});

describe("checkR2VideoExists", () => {
  it("refuses signed-out callers", async () => {
    await expect(
      run(checkR2VideoExists, null, { competitionId: "c", gameId: "g" }),
    ).rejects.toMatchObject({ code: "unauthenticated" });
  });
});

describe("isTrustedTranscodeCaller", () => {
  it("refuses requests without a Google ID token", async () => {
    await expect(isTrustedTranscodeCaller(undefined)).resolves.toBe(false);
    await expect(isTrustedTranscodeCaller("Bearer not-a-jwt")).resolves.toBe(
      false,
    );
  });

  it("refuses tokens from any other service account", async () => {
    await expect(
      isTrustedTranscodeCaller("Bearer outsider-token"),
    ).resolves.toBe(false);
  });

  it("accepts this project's runtime service account", async () => {
    await expect(isTrustedTranscodeCaller("Bearer runtime-token")).resolves.toBe(
      true,
    );
  });
});
