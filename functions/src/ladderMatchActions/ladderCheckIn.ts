import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { LADDER_MATCH_STATUS } from "courtchamps-shared/types";
import type { Ladder, LadderMatch } from "courtchamps-shared/types";
import {
  addLadderMatchCheckIn,
  findLadderCheckInDeviceConflict,
  getCourtCoords,
  getLadderArrival,
  getLadderCheckInCode,
  getLadderCheckInWindow,
  getLadderCheckInWindowEndMs,
  hasUserCheckedIn,
  isAcceptedLadderCheckInWindow,
  isSameLadderMatchSide,
  normalizeLadderCheckInCode,
} from "courtchamps-shared/helpers";

import { requireSignedIn } from "../helpers/callerAuth";
import {
  LADDER_CALLABLE_OPTIONS,
  LADDER_CHECKIN_SECRET,
  LADDER_MATCH_CHECK_INS,
  LADDERS,
  hashDeviceId,
  matchRefFor,
  requireInteger,
  requireString,
  signLadderCheckInToken,
  signaturesMatch,
} from "./common";

/** How many windows back a typed code is still recognised, to say it has expired. */
const EXPIRED_CODE_LOOKBACK_WINDOWS = 15;

interface CheckInDevices {
  /** The device each player checked in on. */
  devices?: Record<string, string>;
  /** The device each player's QR was last issued to. */
  tokenDevices?: Record<string, string>;
}

const checkInDocRef = (db: admin.firestore.Firestore, ladderId: string, matchId: string) =>
  db.collection(LADDER_MATCH_CHECK_INS).doc(`${ladderId}_${matchId}`);

const isOpenForCheckIn = (match: LadderMatch | undefined): match is LadderMatch =>
  !!match && match.matchStatus === LADDER_MATCH_STATUS.ACCEPTED && !!match.acceptedBy;

export type IssueLadderCheckInTokenOutcome =
  | { success: true; window: number; signature: string; code: string; expiresAtMs: number }
  | { success: false; reason: "unavailable" };

export const runIssueLadderCheckInToken = async ({
  db,
  secret,
  userId,
  ladderId,
  matchId,
  deviceId,
  nowMs,
}: {
  db: admin.firestore.Firestore;
  secret: string;
  userId: string;
  ladderId: string;
  matchId: string;
  deviceId: string;
  nowMs: number;
}): Promise<IssueLadderCheckInTokenOutcome> => {
  const matchSnap = await matchRefFor(db, ladderId, matchId).get();
  const match = matchSnap.data() as LadderMatch | undefined;
  if (!isOpenForCheckIn(match) || !(match.participants ?? []).includes(userId)) {
    return { success: false, reason: "unavailable" };
  }
  const window = getLadderCheckInWindow(nowMs);
  const signature = signLadderCheckInToken(secret, {
    ladderId,
    ladderMatchId: matchId,
    userId,
    window,
  });
  await checkInDocRef(db, ladderId, matchId).set(
    { tokenDevices: { [userId]: hashDeviceId(secret, deviceId) } },
    { merge: true },
  );
  return {
    success: true,
    window,
    signature,
    code: getLadderCheckInCode(signature),
    expiresAtMs: getLadderCheckInWindowEndMs(window),
  };
};

export type CheckInLadderMatchRejection =
  | "unavailable"
  | "not_arrived"
  | "court_location_missing"
  | "invalid_code"
  | "code_expired"
  | "same_device";

export type CheckInLadderMatchOutcome =
  | { success: true }
  | { success: false; reason: CheckInLadderMatchRejection };

export type CheckInProof =
  | { method: "qr"; displayerId: string; window: number; signature: string }
  | { method: "code"; code: string };

const findDisplayerForCode = ({
  secret,
  ladderId,
  match,
  userId,
  code,
  nowMs,
}: {
  secret: string;
  ladderId: string;
  match: LadderMatch;
  userId: string;
  code: string;
  nowMs: number;
}): { displayerId: string } | { reason: "invalid_code" | "code_expired" } => {
  const typed = normalizeLadderCheckInCode(code);
  const opponents = (match.participants ?? []).filter(
    (id) => !isSameLadderMatchSide(match, userId, id),
  );
  const current = getLadderCheckInWindow(nowMs);
  for (let back = 0; back <= EXPIRED_CODE_LOOKBACK_WINDOWS; back += 1) {
    const window = current - back;
    for (const displayerId of opponents) {
      const signature = signLadderCheckInToken(secret, {
        ladderId,
        ladderMatchId: match.ladderMatchId,
        userId: displayerId,
        window,
      });
      if (getLadderCheckInCode(signature) === typed) {
        return isAcceptedLadderCheckInWindow(window, nowMs)
          ? { displayerId }
          : { reason: "code_expired" };
      }
    }
  }
  return { reason: "invalid_code" };
};

/**
 * Checks in the caller and the player whose QR or code they used, together:
 * the signed token proves the two phones met. Both must have a server-recorded
 * arrival at the court, they must be on opposite sides, and no phone may check
 * in players it shouldn't (see findLadderCheckInDeviceConflict).
 */
export const runCheckInLadderMatch = async ({
  db,
  secret,
  userId,
  ladderId,
  matchId,
  deviceId,
  proof,
  nowMs,
}: {
  db: admin.firestore.Firestore;
  secret: string;
  userId: string;
  ladderId: string;
  matchId: string;
  deviceId: string;
  proof: CheckInProof;
  nowMs: number;
}): Promise<CheckInLadderMatchOutcome> => {
  const matchRef = matchRefFor(db, ladderId, matchId);
  const ladderRef = db.collection(LADDERS).doc(ladderId);
  const devicesRef = checkInDocRef(db, ladderId, matchId);
  const deviceHash = hashDeviceId(secret, deviceId);

  return db.runTransaction(async (tx): Promise<CheckInLadderMatchOutcome> => {
    const [matchSnap, ladderSnap, devicesSnap] = await Promise.all([
      tx.get(matchRef),
      tx.get(ladderRef),
      tx.get(devicesRef),
    ]);
    const raw = matchSnap.data() as LadderMatch | undefined;
    if (!isOpenForCheckIn(raw)) return { success: false, reason: "unavailable" };
    const match: LadderMatch = { ...raw, ladderMatchId: matchSnap.id };
    if (!(match.participants ?? []).includes(userId)) {
      return { success: false, reason: "unavailable" };
    }
    if (!getCourtCoords(match.court)) {
      return { success: false, reason: "court_location_missing" };
    }

    let displayerId: string;
    if (proof.method === "qr") {
      displayerId = proof.displayerId;
      const expected = signLadderCheckInToken(secret, {
        ladderId,
        ladderMatchId: matchId,
        userId: displayerId,
        window: proof.window,
      });
      if (!signaturesMatch(expected, proof.signature)) {
        return { success: false, reason: "invalid_code" };
      }
      if (!isAcceptedLadderCheckInWindow(proof.window, nowMs)) {
        return { success: false, reason: "code_expired" };
      }
    } else {
      const found = findDisplayerForCode({
        secret,
        ladderId,
        match,
        userId,
        code: proof.code,
        nowMs,
      });
      if ("reason" in found) return { success: false, reason: found.reason };
      displayerId = found.displayerId;
    }

    if (
      !(match.participants ?? []).includes(displayerId) ||
      isSameLadderMatchSide(match, userId, displayerId)
    ) {
      return { success: false, reason: "unavailable" };
    }
    if (!getLadderArrival(match, userId) || !getLadderArrival(match, displayerId)) {
      return { success: false, reason: "not_arrived" };
    }

    const stored = (devicesSnap.data() ?? {}) as CheckInDevices;
    const devices = { ...(stored.devices ?? {}) };
    const displayerDevice = devices[displayerId] ?? stored.tokenDevices?.[displayerId];
    if (!displayerDevice || displayerDevice === deviceHash) {
      return { success: false, reason: "same_device" };
    }
    const ladder = (ladderSnap.data() ?? {}) as Ladder;
    const checks: Array<[string, string]> = [
      [userId, deviceHash],
      [displayerId, displayerDevice],
    ];
    for (const [id, hash] of checks) {
      if (hasUserCheckedIn(match, id)) continue;
      const conflict = findLadderCheckInDeviceConflict({
        match,
        ladder,
        deviceByUser: devices,
        userId: id,
        deviceHash: hash,
      });
      if (conflict) return { success: false, reason: "same_device" };
    }

    const now = new Date(nowMs);
    let checkIn = match.checkIn;
    for (const [id, hash] of checks) {
      if (!hasUserCheckedIn({ checkIn }, id)) {
        checkIn = addLadderMatchCheckIn({ participants: match.participants, checkIn }, id, now);
      }
      devices[id] = devices[id] ?? hash;
    }

    tx.update(matchRef, { checkIn });
    tx.set(devicesRef, { devices }, { merge: true });
    return { success: true };
  });
};

const toProof = (data: Record<string, unknown>): CheckInProof => {
  if (data.method === "qr") {
    return {
      method: "qr",
      displayerId: requireString(data.displayerId, "displayerId"),
      window: requireInteger(data.window, "window"),
      signature: requireString(data.signature, "signature"),
    };
  }
  if (data.method === "code") {
    return { method: "code", code: requireString(data.code, "code") };
  }
  throw new HttpsError("invalid-argument", "method must be qr or code");
};

const wrap = <T>(name: string, run: () => Promise<T>): Promise<T> =>
  run().catch((error) => {
    if (error instanceof HttpsError) throw error;
    console.error(`${name} failed:`, error);
    throw new HttpsError("internal", "Couldn't complete check-in. Please try again.");
  });

/** A fresh signed QR token and code for the caller, valid for the current window. */
export const issueLadderCheckInToken = onCall(
  { ...LADDER_CALLABLE_OPTIONS, secrets: [LADDER_CHECKIN_SECRET] },
  async (request) => {
    const userId = requireSignedIn(request);
    const data = (request.data ?? {}) as Record<string, unknown>;
    return wrap("issueLadderCheckInToken", () =>
      runIssueLadderCheckInToken({
        db: admin.firestore(),
        secret: LADDER_CHECKIN_SECRET.value(),
        userId,
        ladderId: requireString(data.ladderId, "ladderId"),
        matchId: requireString(data.matchId, "matchId"),
        deviceId: requireString(data.deviceId, "deviceId"),
        nowMs: Date.now(),
      }),
    );
  },
);

/** Checks in the caller and the opponent whose QR they scanned or code they typed. */
export const checkInLadderMatch = onCall(
  { ...LADDER_CALLABLE_OPTIONS, secrets: [LADDER_CHECKIN_SECRET] },
  async (request) => {
    const userId = requireSignedIn(request);
    const data = (request.data ?? {}) as Record<string, unknown>;
    return wrap("checkInLadderMatch", () =>
      runCheckInLadderMatch({
        db: admin.firestore(),
        secret: LADDER_CHECKIN_SECRET.value(),
        userId,
        ladderId: requireString(data.ladderId, "ladderId"),
        matchId: requireString(data.matchId, "matchId"),
        deviceId: requireString(data.deviceId, "deviceId"),
        proof: toProof(data),
        nowMs: Date.now(),
      }),
    );
  },
);
