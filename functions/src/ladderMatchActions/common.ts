import { createHmac, timingSafeEqual } from "crypto";
import * as admin from "firebase-admin";
import { defineSecret } from "firebase-functions/params";
import { HttpsError } from "firebase-functions/v2/https";
import type { CallableOptions } from "firebase-functions/v2/https";
import moment from "moment-timezone";

import { getLadderCheckInTokenMessage } from "courtchamps-shared/helpers";

export const LADDER_CHECKIN_SECRET = defineSecret("LADDER_CHECKIN_SECRET");

/** Every ladder match callable: next to Firestore (eur3), App Check required. */
export const LADDER_CALLABLE_OPTIONS: CallableOptions = {
  region: "europe-west1",
  enforceAppCheck: true,
};

const TIMEZONE = "Europe/London";

export const LADDERS = "ladders";
export const LADDER_MATCHES = "ladderMatches";
export const LADDER_MATCH_CHECK_INS = "ladderMatchCheckIns";

/** The report day and time strings in UK time, as the app writes them. */
export const localReportStamp = (now: Date): { date: string; reportedTime: string } => {
  const local = moment.tz(now, TIMEZONE);
  return { date: local.format("DD-MM-YYYY"), reportedTime: local.format("HH:mm") };
};

export const requireString = (value: unknown, name: string): string => {
  if (typeof value !== "string" || value.trim() === "" || value.length > 200) {
    throw new HttpsError("invalid-argument", `${name} is required`);
  }
  return value;
};

export const requireInteger = (value: unknown, name: string): number => {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new HttpsError("invalid-argument", `${name} must be a whole number`);
  }
  return value;
};

export const matchRefFor = (
  db: admin.firestore.Firestore,
  ladderId: string,
  matchId: string,
): admin.firestore.DocumentReference =>
  db.collection(LADDERS).doc(ladderId).collection(LADDER_MATCHES).doc(matchId);

const hmac = (secret: string, message: string): string =>
  createHmac("sha256", secret).update(message).digest("base64url");

/** The signature on one player's check-in token for one window. */
export const signLadderCheckInToken = (
  secret: string,
  input: { ladderId: string; ladderMatchId: string; userId: string; window: number },
): string => hmac(secret, getLadderCheckInTokenMessage(input));

export const signaturesMatch = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** A device id kept on the server only as a keyed hash. */
export const hashDeviceId = (secret: string, deviceId: string): string =>
  hmac(secret, `ladder-device:v1:${deviceId}`);
