import * as functions from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import * as admin from "firebase-admin";
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GAME_VIDEO_TYPE } from "courtchamps-shared/types";
import type {
  Game,
  GameVideo,
  GameVideoType,
  GameVideoUploadPayload,
} from "courtchamps-shared/types";
import {
  COLLECTION_NAMES,
  COMPETITION_TYPES,
  notificationTypes,
} from "courtchamps-shared";
import { buildNotification } from "./helpers/buildNotification";
import { sendNotification } from "./helpers/sendNotification";
import { requireSignedIn } from "./helpers/callerAuth";
import { TRANSCODE_FUNCTION_URL } from "./helpers/transcodeCaller";

const R2_ACCOUNT_ID = defineSecret("R2_ACCOUNT_ID");
const R2_ACCESS_KEY_ID = defineSecret("R2_ACCESS_KEY_ID");
const R2_SECRET_ACCESS_KEY = defineSecret("R2_SECRET_ACCESS_KEY");
const R2_BUCKET_NAME = defineSecret("R2_BUCKET_NAME");
const R2_PUBLIC_URL = defineSecret("R2_PUBLIC_URL");

const R2_SECRETS = [
  R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY,
  R2_BUCKET_NAME,
  R2_PUBLIC_URL,
];


// ─── Helper: trigger transcodeVideo fire-and-forget ───────────────────────────

const triggerTranscode = async (payload: {
  docId: string;
  rawVideoUrl: string;
  rawKey: string;
}) => {
  try {
    // Lazy-loaded so google-auth-library isn't pulled in at cold start for
    // functions in this file that never trigger a transcode.
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth();
    const client = await auth.getIdTokenClient(TRANSCODE_FUNCTION_URL);
    await client.request({
      url: TRANSCODE_FUNCTION_URL,
      method: "POST",
      data: { data: payload },
      headers: { "Content-Type": "application/json" },
    });
    console.log("[videoFunctions] Transcoding triggered for:", payload.docId);
  } catch (error) {
    console.error("[videoFunctions] Failed to trigger transcoding:", error);
    // Non-critical — video still viewable in raw format
  }
};

const disputeVideoPrefix = (competitionId: string, videoId: string) =>
  `disputes/${competitionId}/${videoId}/`;

const isKeySegment = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && !value.includes("/");

const videoKeyPrefix = (
  competitionId: string,
  gameId: string,
  videoType: GameVideoType | undefined,
  videoId: string | undefined,
) =>
  videoType === GAME_VIDEO_TYPE.DISPUTE && videoId
    ? disputeVideoPrefix(competitionId, videoId)
    : `games/${competitionId}/${gameId}/`;

// ─── 1. Generate a presigned URL for the device to upload directly to R2 ──────

type GenerateUrlData = {
  competitionId: string;
  gameId: string;
  fileType: string;
  videoType?: GameVideoType;
  videoId?: string;
};

type GenerateUrlResponse = {
  uploadUrl: string;
  publicUrl: string;
  key: string;
};

export const generateR2UploadUrl = functions.https.onCall(
  { secrets: R2_SECRETS },
  async (
    request: functions.https.CallableRequest<GenerateUrlData>,
  ): Promise<GenerateUrlResponse> => {
    requireSignedIn(request);
    const { competitionId, gameId, videoType, videoId } = request.data;
    const isDispute = videoType === GAME_VIDEO_TYPE.DISPUTE;

    if (
      !isKeySegment(competitionId) ||
      !isKeySegment(gameId) ||
      (isDispute && !isKeySegment(videoId))
    ) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "competitionId and gameId are required (and videoId for dispute videos).",
      );
    }

    const r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID.value()}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID.value(),
        secretAccessKey: R2_SECRET_ACCESS_KEY.value(),
      },
    });

    const timestamp = Date.now();
    const key = `${videoKeyPrefix(competitionId, gameId, videoType, videoId)}${timestamp}.mp4`;

    // Every app build asks for video/mp4; never let a caller choose (e.g.
    // text/html would make the public bucket serve their page).
    const command = new PutObjectCommand({
      Bucket: R2_BUCKET_NAME.value(),
      Key: key,
      ContentType: "video/mp4",
    });

    const uploadUrl = await getSignedUrl(r2Client, command, {
      expiresIn: 3600,
    });
    const publicUrl = `${R2_PUBLIC_URL.value()}/${key}`;

    return { uploadUrl, publicUrl, key };
  },
);

// ─── 2. Patch the game document with videoUrl and write to gameVideos ─────────

export const updateGameVideoUrl = functions.https.onCall(
  { secrets: R2_SECRETS },
  async (request: functions.https.CallableRequest<GameVideoUploadPayload>) => {
    const uid = requireSignedIn(request);
    const {
      gameId,
      competitionId,
      competitionName,
      competitionType,
      videoUrl,
      gamescore,
      date,
      postedBy,
      teams,
      videoLength = undefined,
      matchId = undefined,
      videoType = GAME_VIDEO_TYPE.GAME,
      videoId = undefined,
    } = request.data;
    const isDispute = videoType === GAME_VIDEO_TYPE.DISPUTE;
    if (isDispute && !videoId) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "videoId is required for dispute videos.",
      );
    }
    if (postedBy?.userId !== uid) {
      throw new functions.https.HttpsError(
        "permission-denied",
        "You can only post your own videos.",
      );
    }
    if (
      !isKeySegment(competitionId) ||
      !isKeySegment(gameId) ||
      (isDispute && !isKeySegment(videoId)) ||
      typeof videoUrl !== "string" ||
      !videoUrl.startsWith(
        `${R2_PUBLIC_URL.value()}/${videoKeyPrefix(competitionId, gameId, videoType, videoId)}`,
      )
    ) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "That video isn't an upload for this game.",
      );
    }

    const db = admin.firestore();

    const isTournament = competitionType === COMPETITION_TYPES.TOURNAMENT;
    const isLadder = competitionType === COMPETITION_TYPES.LADDER;

    // Ladder games live in a match subcollection; league/tournament games live
    // on the competition doc. Resolve the doc that holds this game's array.
    const competitionRef = isLadder
      ? db
          .collection("ladders")
          .doc(competitionId)
          .collection("ladderMatches")
          .doc(matchId as string)
      : db
          .collection(
            isTournament
              ? COLLECTION_NAMES.tournaments
              : COLLECTION_NAMES.leagues,
          )
          .doc(competitionId);
    const competitionSnap = await competitionRef.get();

    // ── Check if this user already has a video for this game ─────────────
    // Dispute evidence gets its own doc per upload, so it never replaces the
    // player's match video (or an earlier dispute video).
    const docId = isDispute
      ? (videoId as string)
      : `${gameId}_${postedBy.userId}`;
    const existingDoc = await db
      .collection(COLLECTION_NAMES.gameVideos)
      .doc(docId)
      .get();

    if (
      existingDoc.exists &&
      existingDoc.data()?.postedBy?.userId !== uid
    ) {
      throw new functions.https.HttpsError(
        "permission-denied",
        "You can only replace your own videos.",
      );
    }
    const oldVideoUrl = existingDoc.data()?.videoUrl as string | undefined;
    if (isDispute && existingDoc.exists && oldVideoUrl === videoUrl) return;
    const isReplacing = !isDispute && existingDoc.exists;

    // ── Delete old raw + transcoded R2 files if replacing ─────────────────
    if (isReplacing && oldVideoUrl) {
      try {
        const r2Client = new S3Client({
          region: "auto",
          endpoint: `https://${R2_ACCOUNT_ID.value()}.r2.cloudflarestorage.com`,
          credentials: {
            accessKeyId: R2_ACCESS_KEY_ID.value(),
            secretAccessKey: R2_SECRET_ACCESS_KEY.value(),
          },
        });
        const oldKey = oldVideoUrl.replace(`${R2_PUBLIC_URL.value()}/`, "");
        const oldRawKey = oldKey
          .replace("_compressed.mp4", ".mp4")
          .replace("_720p.mp4", ".mp4");
        const oldTranscodedKey =
          oldKey.includes("_compressed") || oldKey.includes("_720p")
            ? oldKey
            : oldKey.replace(".mp4", "_compressed.mp4");

        await Promise.allSettled([
          r2Client.send(
            new DeleteObjectCommand({
              Bucket: R2_BUCKET_NAME.value(),
              Key: oldRawKey,
            }),
          ),
          r2Client.send(
            new DeleteObjectCommand({
              Bucket: R2_BUCKET_NAME.value(),
              Key: oldTranscodedKey,
            }),
          ),
        ]);
      } catch (error) {
        console.error("[videoFunctions] Failed to delete old R2 files:", error);
      }
    }

    // ── Build gameVideo record ────────────────────────────────────────────
    const gameVideoRecord: GameVideo = {
      gameId,
      videoUrl,
      competitionId,
      competitionName,
      competitionType,
      postedBy,
      gamescore,
      date,
      createdAt: new Date(),
      likes: 0,
      likedBy: [],
      views: 0,
      commentCount: 0,
      teams,
      videoApproved: true,
      transcoded: false,
      ...(videoLength !== undefined ? { videoLength } : {}),
      videoType,
      ...(isDispute ? { videoId: docId } : {}),
      ...(isLadder && matchId ? { matchId } : {}),
      playerIds: [
        teams.team1?.player1?.userId,
        teams.team1?.player2?.userId,
        teams.team2?.player1?.userId,
        teams.team2?.player2?.userId,
      ].filter(Boolean) as string[],
    };

    // ── Update competition document ───────────────────────────────────────
    // Dispute evidence isn't a match video: no videoCount bump, no "uploaded
    // a video" notification, and it never appears in feeds.
    if (isDispute) {
      await db
        .collection(COLLECTION_NAMES.gameVideos)
        .doc(docId)
        .set(gameVideoRecord);
    } else if (competitionType === COMPETITION_TYPES.TOURNAMENT) {
      const fixtures = competitionSnap.data()?.fixtures ?? [];
      const updatedFixtures = fixtures.map(
        (round: { round: number; games: Game[] }) => ({
          ...round,
          games: round.games.map((game: Game) =>
            game.gameId === gameId
              ? {
                  ...game,
                  videoCount: isReplacing
                    ? (game.videoCount ?? 1)
                    : (game.videoCount ?? 0) + 1,
                }
              : game,
          ),
        }),
      );

      await Promise.all([
        competitionRef.update({ fixtures: updatedFixtures }),
        db
          .collection(COLLECTION_NAMES.gameVideos)
          .doc(docId)
          .set(gameVideoRecord),
      ]);
    } else {
      const games: Game[] = competitionSnap.data()?.games ?? [];
      const updatedGames = games.map((game) =>
        game.gameId === gameId
          ? {
              ...game,
              videoCount: isReplacing
                ? (game.videoCount ?? 1)
                : (game.videoCount ?? 0) + 1,
            }
          : game,
      );

      await Promise.all([
        competitionRef.update({ games: updatedGames }),
        db
          .collection(COLLECTION_NAMES.gameVideos)
          .doc(docId)
          .set(gameVideoRecord),
      ]);
    }

    // ── Remove the pending-upload record now the video is attached ─────────
    // The client also deletes this, but only after this callable resolves
    // on-device — which can be delayed or skipped when the app is backgrounded,
    // leaving the upload toast stuck at 100%. Deleting server-side clears it as
    // soon as the attach is confirmed, regardless of client lifecycle.
    try {
      await db
        .collection(COLLECTION_NAMES.pendingVideoUploads)
        .doc(isDispute ? docId : gameId)
        .delete();
    } catch (error) {
      console.error("[videoFunctions] Failed to delete pending record:", error);
    }

    // ── Notify other players ──────────────────────────────────────────────
    const playerUserIds = [
      teams.team1?.player1?.userId,
      teams.team1?.player2?.userId,
      teams.team2?.player1?.userId,
      teams.team2?.player2?.userId,
    ].filter((uid): uid is string => !!uid && uid !== postedBy.userId);

    const notificationData = {
      gameId,
      competitionId,
      competitionType,
      competitionName,
      gamescore,
      date,
      team1: teams.team1,
      team2: teams.team2,
      ...(isLadder && matchId ? { ladderId: competitionId, matchId } : {}),
    };

    await Promise.all(
      (isDispute ? [] : playerUserIds).map((userId) =>
        buildNotification({
          key: "video.uploaded",
          vars: { name: postedBy.firstName, competition: competitionName },
          recipientId: userId,
          senderId: postedBy.userId,
          data: notificationData,
        }).then(sendNotification),
      ),
    );

    // ── Trigger transcoding fire-and-forget ───────────────────────────────
    const rawKey = videoUrl.replace(`${R2_PUBLIC_URL.value()}/`, "");
    triggerTranscode({ docId, rawVideoUrl: videoUrl, rawKey });
  },
);

// ─── 3. Check if R2 has the file — used by recovery on app launch ─────────────

type CheckR2VideoData = {
  gameId: string;
  competitionId: string;
  videoType?: GameVideoType;
  videoId?: string;
};

type CheckR2VideoResponse = {
  videoUrl: string | null;
};

export const checkR2VideoExists = functions.https.onCall(
  { secrets: R2_SECRETS },
  async (
    request: functions.https.CallableRequest<CheckR2VideoData>,
  ): Promise<CheckR2VideoResponse> => {
    requireSignedIn(request);
    const { gameId, competitionId, videoType, videoId } = request.data;
    if (
      !isKeySegment(competitionId) ||
      !isKeySegment(gameId) ||
      (videoId !== undefined && !isKeySegment(videoId))
    ) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "competitionId and gameId are required.",
      );
    }

    const r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID.value()}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID.value(),
        secretAccessKey: R2_SECRET_ACCESS_KEY.value(),
      },
    });

    const prefix = videoKeyPrefix(competitionId, gameId, videoType, videoId);

    try {
      const listResult = await r2Client.send(
        new ListObjectsV2Command({
          Bucket: R2_BUCKET_NAME.value(),
          Prefix: prefix,
          MaxKeys: 1,
        }),
      );

      const file = listResult.Contents?.[0];
      if (file?.Key) {
        return { videoUrl: `${R2_PUBLIC_URL.value()}/${file.Key}` };
      }

      return { videoUrl: null };
    } catch {
      return { videoUrl: null };
    }
  },
);
