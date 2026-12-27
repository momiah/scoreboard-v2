import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import type { Game, LadderMatch } from "courtchamps-shared/types";
import type { LadderApprovalRejection } from "courtchamps-shared/helpers";

import { applyLadderGameApproval } from "../helpers/applyLadderGameApproval";
import { requireSignedIn } from "../helpers/callerAuth";
import {
  LADDER_CALLABLE_OPTIONS,
  LADDERS,
  matchRefFor,
  requireString,
} from "./common";

export type ApproveLadderGameOutcome =
  | { success: true; fullyApproved: boolean; matchCompleted: boolean }
  | { success: false; reason: LadderApprovalRejection | "match_not_found" };

const alreadyApprovedBy = (game: Game | undefined, userId: string): boolean =>
  !!game && (game.approvers ?? []).some((a) => a.userId === userId);

export const runApproveLadderGame = async ({
  db,
  userId,
  ladderId,
  matchId,
  gameId,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  ladderId: string;
  matchId: string;
  gameId: string;
  now: Date;
}): Promise<ApproveLadderGameOutcome> => {
  const matchRef = matchRefFor(db, ladderId, matchId);
  const ladderRef = db.collection(LADDERS).doc(ladderId);
  const userRef = db.collection("users").doc(userId);
  return db.runTransaction(async (tx): Promise<ApproveLadderGameOutcome> => {
    const [matchSnap, ladderSnap, userSnap] = await Promise.all([
      tx.get(matchRef),
      tx.get(ladderRef),
      tx.get(userRef),
    ]);
    if (!matchSnap.exists) return { success: false, reason: "match_not_found" };
    const match = { ...(matchSnap.data() as LadderMatch), ladderMatchId: matchSnap.id };
    const game = (match.games ?? []).find((g) => g.gameId === gameId);
    if (alreadyApprovedBy(game, userId)) {
      const approved = game?.approvalStatus === "approved";
      return {
        success: true,
        fullyApproved: approved,
        matchCompleted: approved && match.matchStatus === "completed",
      };
    }

    const plan = await applyLadderGameApproval({
      db,
      tx,
      ladderRef,
      matchRef,
      match,
      gameId,
      actor: {
        kind: "user",
        userId,
        username: (userSnap.data()?.username as string | undefined) ?? "",
      },
      ladderStatus: ladderSnap.data()?.status,
      now,
    });
    if ("reason" in plan) return { success: false, reason: plan.reason };
    return {
      success: true,
      fullyApproved: plan.fullyApproved,
      matchCompleted: plan.matchCompleted,
    };
  });
};

/** An opponent approves a reported ladder game; the server scores it. */
export const approveLadderGame = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return runApproveLadderGame({
    db: admin.firestore(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    matchId: requireString(data.matchId, "matchId"),
    gameId: requireString(data.gameId, "gameId"),
    now: new Date(),
  }).catch((error) => {
    if (error instanceof HttpsError) throw error;
    console.error("approveLadderGame failed:", error);
    throw new HttpsError("internal", "Couldn't approve the game");
  });
});
