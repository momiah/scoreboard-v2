import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import {
  DISPUTE_ACTIVE_STAGES,
  DISPUTES_COLLECTION,
} from "courtchamps-shared/types";
import type {
  Dispute,
  DisputeEvidence,
  Ladder,
  LadderMatch,
} from "courtchamps-shared/types";
import {
  LADDER_DISPUTE_PLAYER_RESOLUTION,
  canTakeLadderDisputeAction,
  isLadderMatchPlayFrozen,
  planLadderDisputeEvidence,
  planLadderDisputeOpen,
} from "courtchamps-shared/helpers";
import type {
  LadderDisputeEvidenceRejection,
  LadderDisputeOpenRejection,
  LadderDisputePlayerAction,
} from "courtchamps-shared/helpers";

import { resolveDisputeAsSystem } from "../autoVoidLadderDisputes";
import { requireSignedIn } from "../helpers/callerAuth";
import {
  LADDER_CALLABLE_OPTIONS,
  LADDERS,
  localReportStamp,
  matchRefFor,
  requireInteger,
  requireString,
} from "./common";

const toEvidence = (value: unknown): DisputeEvidence => {
  const raw = (value ?? {}) as Record<string, unknown>;
  const evidence: DisputeEvidence = {};
  if (typeof raw.note === "string") evidence.note = raw.note.slice(0, 2000);
  if (typeof raw.videoId === "string") evidence.videoId = raw.videoId;
  if (raw.courtPositions && typeof raw.courtPositions === "object") {
    evidence.courtPositions = raw.courtPositions as DisputeEvidence["courtPositions"];
  }
  return evidence;
};

const isFrozen = async (
  tx: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  ladderId: string,
  matchId: string,
): Promise<boolean> => {
  const [ladderSnap, matchSnap] = await Promise.all([
    tx.get(db.collection(LADDERS).doc(ladderId)),
    tx.get(matchRefFor(db, ladderId, matchId)),
  ]);
  return isLadderMatchPlayFrozen(
    ladderSnap.data()?.status,
    matchSnap.data() as LadderMatch | undefined,
  );
};

export type OpenLadderDisputeOutcome =
  | { success: true; disputeId: string }
  | {
      success: false;
      reason: LadderDisputeOpenRejection | "match_not_found";
      message?: string;
    };

export const runOpenLadderDispute = async ({
  db,
  userId,
  ladderId,
  matchId,
  gameId,
  score1,
  score2,
  evidence,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  ladderId: string;
  matchId: string;
  gameId: string;
  score1: number;
  score2: number;
  evidence: DisputeEvidence;
  now: Date;
}): Promise<OpenLadderDisputeOutcome> => {
  const matchRef = matchRefFor(db, ladderId, matchId);
  const ladderRef = db.collection(LADDERS).doc(ladderId);
  const disputeRef = db.collection(DISPUTES_COLLECTION).doc();
  return db.runTransaction(async (tx): Promise<OpenLadderDisputeOutcome> => {
    const [matchSnap, ladderSnap, existing] = await Promise.all([
      tx.get(matchRef),
      tx.get(ladderRef),
      tx.get(db.collection(DISPUTES_COLLECTION).where("gameId", "==", gameId)),
    ]);
    if (!matchSnap.exists) return { success: false, reason: "match_not_found" };
    const match = { ...(matchSnap.data() as LadderMatch), ladderMatchId: matchSnap.id };

    const plan = planLadderDisputeOpen({
      ladderId,
      ladder: ladderSnap.data() as Ladder | undefined,
      match,
      gameId,
      openerId: userId,
      score1,
      score2,
      evidence,
      activeDisputeExists: existing.docs.some((d) =>
        DISPUTE_ACTIVE_STAGES.includes((d.data() as Dispute).stage),
      ),
      disputeId: disputeRef.id,
      now,
      ...localReportStamp(now),
    });
    if ("reason" in plan) return { success: false, reason: plan.reason, message: plan.message };

    tx.set(disputeRef, plan.dispute);
    tx.update(matchRef, { games: plan.games });
    return { success: true, disputeId: disputeRef.id };
  });
};

export type AddLadderDisputeEvidenceOutcome =
  | { success: true }
  | { success: false; reason: LadderDisputeEvidenceRejection | "not_found" };

export const runAddLadderDisputeEvidence = async ({
  db,
  userId,
  disputeId,
  evidence,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  disputeId: string;
  evidence: DisputeEvidence;
  now: Date;
}): Promise<AddLadderDisputeEvidenceOutcome> => {
  const disputeRef = db.collection(DISPUTES_COLLECTION).doc(disputeId);
  return db.runTransaction(async (tx): Promise<AddLadderDisputeEvidenceOutcome> => {
    const snap = await tx.get(disputeRef);
    if (!snap.exists) return { success: false, reason: "not_found" };
    const dispute = snap.data() as Dispute;
    const frozen = await isFrozen(tx, db, dispute.ladderId, dispute.ladderMatchId);
    const plan = planLadderDisputeEvidence({ dispute, userId, evidence, frozen, now });
    if ("reason" in plan) return { success: false, reason: plan.reason };
    tx.update(disputeRef, plan.update);
    return { success: true };
  });
};

export type ResolveLadderDisputeOutcome =
  | { success: true }
  | {
      success: false;
      reason: "not_opener" | "not_reporter_side" | "resolved" | "frozen" | "not_found";
    };

const DENIED: Record<LadderDisputePlayerAction, "not_opener" | "not_reporter_side"> = {
  cancel: "not_opener",
  accept: "not_reporter_side",
};

export const runResolveLadderDispute = async ({
  db,
  userId,
  disputeId,
  action,
  now,
}: {
  db: admin.firestore.Firestore;
  userId: string;
  disputeId: string;
  action: LadderDisputePlayerAction;
  now: Date;
}): Promise<ResolveLadderDisputeOutcome> => {
  const resolution = LADDER_DISPUTE_PLAYER_RESOLUTION[action];
  let outcome: ResolveLadderDisputeOutcome = { success: false, reason: "not_found" };
  const disputeRef = db.collection(DISPUTES_COLLECTION).doc(disputeId);
  const resolved = await resolveDisputeAsSystem({
    db,
    disputeRef,
    nowMs: now.getTime(),
    resolution,
    actorId: userId,
    isDue: async (dispute, tx) => {
      if (!canTakeLadderDisputeAction(dispute, userId, action)) {
        outcome = { success: false, reason: DENIED[action] };
        return false;
      }
      if (!DISPUTE_ACTIVE_STAGES.includes(dispute.stage)) {
        outcome =
          dispute.resolution === resolution && dispute.resolvedBy === userId
            ? { success: true }
            : { success: false, reason: "resolved" };
        return false;
      }
      if (await isFrozen(tx, db, dispute.ladderId, dispute.ladderMatchId)) {
        outcome = { success: false, reason: "frozen" };
        return false;
      }
      return true;
    },
  });
  return resolved ? { success: true } : outcome;
};

const toAction = (value: unknown): LadderDisputePlayerAction => {
  if (value === "cancel" || value === "accept") return value;
  throw new HttpsError("invalid-argument", "action must be cancel or accept");
};

const wrap = <T>(name: string, run: () => Promise<T>): Promise<T> =>
  run().catch((error) => {
    if (error instanceof HttpsError) throw error;
    console.error(`${name} failed:`, error);
    throw new HttpsError("internal", "Something went wrong. Please try again.");
  });

/** The reporter's opponent disputes a ladder game with corrected scores and evidence. */
export const openLadderDispute = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return wrap("openLadderDispute", () =>
    runOpenLadderDispute({
      db: admin.firestore(),
      userId,
      ladderId: requireString(data.ladderId, "ladderId"),
      matchId: requireString(data.matchId, "matchId"),
      gameId: requireString(data.gameId, "gameId"),
      score1: requireInteger(data.score1, "score1"),
      score2: requireInteger(data.score2, "score2"),
      evidence: toEvidence(data.evidence),
      now: new Date(),
    }),
  );
});

/** A player in a disputed game adds a note or a video. */
export const addLadderDisputeEvidence = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return wrap("addLadderDisputeEvidence", () =>
    runAddLadderDisputeEvidence({
      db: admin.firestore(),
      userId,
      disputeId: requireString(data.disputeId, "disputeId"),
      evidence: toEvidence(data.evidence),
      now: new Date(),
    }),
  );
});

/** The opener cancels a dispute, or the reporter's side accepts the corrected score. */
export const resolveLadderDispute = onCall(LADDER_CALLABLE_OPTIONS, async (request) => {
  const userId = requireSignedIn(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  return wrap("resolveLadderDispute", () =>
    runResolveLadderDispute({
      db: admin.firestore(),
      userId,
      disputeId: requireString(data.disputeId, "disputeId"),
      action: toAction(data.action),
      now: new Date(),
    }),
  );
});
