import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import {
  REPORTS_COLLECTION,
  REPORT_REASONS,
  REPORT_STATUS,
} from "courtchamps-shared/types";
import type { Ladder, LadderMatch, Report } from "courtchamps-shared/types";
import { planLadderNoShowReport } from "courtchamps-shared/helpers";
import type { LadderNoShowRejection } from "courtchamps-shared/helpers";

import { requireSignedIn } from "../helpers/callerAuth";
import {
  LADDER_CALLABLE_OPTIONS,
  LADDERS,
  matchRefFor,
  requireString,
} from "./common";

export type ReportLadderNoShowOutcome =
  | { success: true }
  | { success: false; reason: LadderNoShowRejection | "exists" | "match_not_found" };

/**
 * A player reports that their opponent didn't turn up. The report's target and
 * walkover winner come from the match; an admin approves or declines it.
 */
export const runReportLadderNoShow = async ({
  db,
  userId,
  ladderId,
  matchId,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  ladderId: string;
  matchId: string;
  now: Date;
}): Promise<ReportLadderNoShowOutcome> => {
  const matchRef = matchRefFor(db, ladderId, matchId);
  const ladderRef = db.collection(LADDERS).doc(ladderId);
  const reportRef = db.collection(REPORTS_COLLECTION).doc();
  return db.runTransaction(async (tx): Promise<ReportLadderNoShowOutcome> => {
    const [matchSnap, ladderSnap, existing] = await Promise.all([
      tx.get(matchRef),
      tx.get(ladderRef),
      tx.get(
        db
          .collection(REPORTS_COLLECTION)
          .where("ladderMatchId", "==", matchId)
          .where("reason", "==", REPORT_REASONS.NO_SHOW),
      ),
    ]);
    if (!matchSnap.exists) return { success: false, reason: "match_not_found" };
    if (existing.docs.some((d) => (d.data() as Report).status !== REPORT_STATUS.REJECTED)) {
      return { success: false, reason: "exists" };
    }
    const match = { ...(matchSnap.data() as LadderMatch), ladderMatchId: matchSnap.id };
    const plan = planLadderNoShowReport({
      ladderId,
      ladder: ladderSnap.data() as Ladder | undefined,
      match,
      claimantUserId: userId,
      now,
    });
    if ("reason" in plan) return { success: false, reason: plan.reason };

    tx.set(reportRef, {
      ...plan.report,
      reportId: reportRef.id,
      status: REPORT_STATUS.PENDING,
      createdAt: now,
      resolvedAt: null,
      resolvedBy: null,
    });
    tx.update(matchRef, { noShowReported: true });
    return { success: true };
  });
};

export const reportLadderNoShow = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return runReportLadderNoShow({
    db: admin.firestore(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    matchId: requireString(data.matchId, "matchId"),
    now: new Date(),
  }).catch((error) => {
    if (error instanceof HttpsError) throw error;
    console.error("reportLadderNoShow failed:", error);
    throw new HttpsError("internal", "Couldn't report the no-show");
  });
});
