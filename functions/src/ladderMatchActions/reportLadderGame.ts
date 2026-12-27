import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import type { Ladder, LadderMatch } from "courtchamps-shared/types";
import { planLadderGameReport } from "courtchamps-shared/helpers";
import type { LadderGameReportRejection } from "courtchamps-shared/helpers";

import { requireSignedIn } from "../helpers/callerAuth";
import {
  LADDER_CALLABLE_OPTIONS,
  LADDERS,
  localReportStamp,
  matchRefFor,
  requireInteger,
  requireString,
} from "./common";

export type ReportLadderGameOutcome =
  | { success: true; opponentUserIds: string[] }
  | { success: false; reason: LadderGameReportRejection | "match_not_found"; message?: string };

export const runReportLadderGame = async ({
  db,
  userId,
  ladderId,
  matchId,
  gameId,
  score1,
  score2,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  ladderId: string;
  matchId: string;
  gameId: string;
  score1: number;
  score2: number;
  now: Date;
}): Promise<ReportLadderGameOutcome> => {
  const matchRef = matchRefFor(db, ladderId, matchId);
  const ladderRef = db.collection(LADDERS).doc(ladderId);
  return db.runTransaction(async (tx): Promise<ReportLadderGameOutcome> => {
    const [matchSnap, ladderSnap] = await Promise.all([tx.get(matchRef), tx.get(ladderRef)]);
    if (!matchSnap.exists) return { success: false, reason: "match_not_found" };
    const match = { ...(matchSnap.data() as LadderMatch), ladderMatchId: matchSnap.id };

    const plan = planLadderGameReport({
      match,
      ladder: ladderSnap.data() as Ladder | undefined,
      gameId,
      reporterId: userId,
      score1,
      score2,
      now,
      ...localReportStamp(now),
    });
    if ("reason" in plan) return { success: false, reason: plan.reason, message: plan.message };
    if (plan.alreadyReported) return { success: true, opponentUserIds: [] };

    tx.update(matchRef, {
      games: plan.games,
      lastUpdated: now,
      [`gameReportedAt.${gameId}`]: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { success: true, opponentUserIds: plan.opponentUserIds };
  });
};

/** A player reports a ladder game's score. The server builds and saves the game. */
export const reportLadderGame = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return runReportLadderGame({
    db: admin.firestore(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    matchId: requireString(data.matchId, "matchId"),
    gameId: requireString(data.gameId, "gameId"),
    score1: requireInteger(data.score1, "score1"),
    score2: requireInteger(data.score2, "score2"),
    now: new Date(),
  }).catch((error) => {
    if (error instanceof HttpsError) throw error;
    console.error("reportLadderGame failed:", error);
    throw new HttpsError("internal", "Couldn't report the game");
  });
});
