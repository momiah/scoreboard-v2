import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as admin from "firebase-admin";

import {
  SPORTSMANSHIP_RATINGS_SUBCOLLECTION,
  SPORTSMANSHIP_RATING_WINDOW_HOURS,
  getSportsmanshipOpponents,
  getSportsmanshipRatingClosesAt,
  planSportsmanshipRelease,
} from "courtchamps-shared";
import type {
  NotificationKey,
  SportsmanshipRating,
  SportsmanshipRatingSubmission,
} from "courtchamps-shared";
import type { LadderMatch } from "courtchamps-shared/types";

import { buildNotification } from "./helpers/buildNotification";
import { sendNotification } from "./helpers/sendNotification";

const LADDERS = "ladders";
const LADDER_MATCHES = "ladderMatches";
const HOUR_MS = 60 * 60 * 1000;

type RatingNotificationKey = Extract<
  NotificationKey,
  "ladderMatch.ratePrompt" | "ladderMatch.ratingWaiting" | "ladderMatch.ratingsRevealed"
>;

const NOTIFICATION_ID_PREFIX: Record<RatingNotificationKey, string> = {
  "ladderMatch.ratePrompt": "rating-prompt",
  "ladderMatch.ratingWaiting": "rating-waiting",
  "ladderMatch.ratingsRevealed": "ratings-revealed",
};

const matchRef = (db: admin.firestore.Firestore, ladderId: string, matchId: string) =>
  db.collection(LADDERS).doc(ladderId).collection(LADDER_MATCHES).doc(matchId);

const playerNames = async (
  db: admin.firestore.Firestore,
  userIds: string[],
): Promise<Map<string, string>> => {
  const unique = [...new Set(userIds)];
  const snaps = unique.length
    ? await db.getAll(...unique.map((id) => db.collection("users").doc(id)))
    : [];
  return new Map(
    snaps.map((snap) => {
      const user = snap.data() ?? {};
      return [snap.id, user.displayName || user.firstName || user.username || "your opponent"];
    }),
  );
};

const opponentName = (
  match: LadderMatch,
  userId: string,
  names: Map<string, string>,
): string =>
  (getSportsmanshipOpponents({ match, userId })?.opponentIds ?? [])
    .map((id) => names.get(id) ?? "your opponent")
    .join(" & ") || "your opponent";

const notifyPlayers = async ({
  db,
  key,
  ladderId,
  matchId,
  match,
  userIds,
}: {
  db: admin.firestore.Firestore;
  key: RatingNotificationKey;
  ladderId: string;
  matchId: string;
  match: LadderMatch;
  userIds: string[];
}): Promise<void> => {
  const recipients = [...new Set(userIds)];
  if (!recipients.length) return;
  const names = await playerNames(db, match.participants ?? []);
  await Promise.all(
    recipients.map(async (recipientId) =>
      sendNotification(
        await buildNotification({
          key,
          vars: { opponent: opponentName(match, recipientId, names) },
          recipientId,
          senderId: "system",
          data: { ladderId, matchId },
        }),
        { id: `${NOTIFICATION_ID_PREFIX[key]}-${matchId}-${recipientId}` },
      ),
    ),
  );
};

/** Opens rating for a played-out match: flags it for release and asks every player to rate. */
export const openSportsmanshipRating = async ({
  db,
  ladderId,
  matchId,
  match,
}: {
  db: admin.firestore.Firestore;
  ladderId: string;
  matchId: string;
  match: LadderMatch;
}): Promise<void> => {
  if (!getSportsmanshipRatingClosesAt(match)) return;
  await matchRef(db, ladderId, matchId).update({ ratingsPending: true });
  await notifyPlayers({
    db,
    key: "ladderMatch.ratePrompt",
    ladderId,
    matchId,
    match,
    userIds: match.participants ?? [],
  });
};

/**
 * Releases a match's ratings onto the rated players' profiles once everyone
 * has rated or the window has closed. Returns who has rated so far while it
 * isn't ready, and null once released or when nothing is pending.
 */
export const releaseSportsmanshipRatings = async ({
  db,
  ladderId,
  matchId,
  now,
}: {
  db: admin.firestore.Firestore;
  ladderId: string;
  matchId: string;
  now: Date;
}): Promise<{ match: LadderMatch; ratedIds: string[] } | null> => {
  const ref = matchRef(db, ladderId, matchId);
  const outcome = await db.runTransaction(async (transaction) => {
    const matchSnap = await transaction.get(ref);
    const match = matchSnap.data() as LadderMatch | undefined;
    if (!match || !(match as { ratingsPending?: boolean }).ratingsPending) return null;
    const ratingsSnap = await transaction.get(ref.collection(SPORTSMANSHIP_RATINGS_SUBCOLLECTION));
    const submissions = ratingsSnap.docs.map(
      (doc) => ({ ...doc.data(), fromUserId: doc.id }) as SportsmanshipRatingSubmission,
    );
    const release = planSportsmanshipRelease({ match, ladderId, matchId, submissions, now });
    if (!release.ready) {
      return {
        match,
        ready: false,
        ratedIds: submissions.map((submission) => submission.fromUserId),
        released: [] as string[],
      };
    }
    const byUser = new Map<string, SportsmanshipRating[]>();
    for (const entry of release.entries) {
      byUser.set(entry.userId, [...(byUser.get(entry.userId) ?? []), entry.rating]);
    }
    for (const [userId, ratings] of byUser) {
      transaction.set(
        db.collection("users").doc(userId),
        { sportsmanship: { history: admin.firestore.FieldValue.arrayUnion(...ratings) } },
        { merge: true },
      );
    }
    transaction.update(ref, {
      ratingsPending: false,
      ratingsReleasedAt: admin.firestore.Timestamp.fromDate(now),
    });
    return { match, ready: true, ratedIds: [] as string[], released: [...byUser.keys()] };
  });
  if (!outcome) return null;
  if (!outcome.ready) return { match: outcome.match, ratedIds: outcome.ratedIds };
  await notifyPlayers({
    db,
    key: "ladderMatch.ratingsRevealed",
    ladderId,
    matchId,
    match: outcome.match,
    userIds: outcome.released,
  });
  return null;
};

export const onSportsmanshipRatingCreated = onDocumentCreated(
  `${LADDERS}/{ladderId}/${LADDER_MATCHES}/{matchId}/${SPORTSMANSHIP_RATINGS_SUBCOLLECTION}/{raterId}`,
  async (event) => {
    const { ladderId, matchId, raterId } = event.params;
    const db = admin.firestore();
    try {
      const pending = await releaseSportsmanshipRatings({ db, ladderId, matchId, now: new Date() });
      if (!pending) return;
      const rated = getSportsmanshipOpponents({ match: pending.match, userId: raterId });
      const waiting = (rated?.opponentIds ?? []).filter((id) => !pending.ratedIds.includes(id));
      await notifyPlayers({
        db,
        key: "ladderMatch.ratingWaiting",
        ladderId,
        matchId,
        match: pending.match,
        userIds: waiting,
      });
    } catch (error) {
      console.error(`[ratings] could not process rating ${ladderId}/${matchId}/${raterId}:`, error);
    }
  },
);

/** Releases every match whose rating window has closed. */
export const runReleaseClosedSportsmanshipRatings = async ({
  db,
  now,
}: {
  db: admin.firestore.Firestore;
  now: Date;
}): Promise<number> => {
  const cutoff = new Date(now.getTime() - SPORTSMANSHIP_RATING_WINDOW_HOURS * HOUR_MS);
  const snapshot = await db
    .collectionGroup(LADDER_MATCHES)
    .where("ratingsPending", "==", true)
    .where("completedAt", "<=", cutoff)
    .get();
  let released = 0;
  for (const doc of snapshot.docs) {
    const ladderId = doc.ref.parent.parent?.id;
    if (!ladderId) continue;
    try {
      await releaseSportsmanshipRatings({ db, ladderId, matchId: doc.id, now });
      released += 1;
    } catch (error) {
      console.error(`[ratings] could not release ${ladderId}/${doc.id}:`, error);
    }
  }
  return released;
};

export const releaseClosedSportsmanshipRatings = onSchedule(
  { schedule: "every 60 minutes", timeZone: "Europe/London", timeoutSeconds: 540 },
  async () => {
    const released = await runReleaseClosedSportsmanshipRatings({
      db: admin.firestore(),
      now: new Date(),
    });
    console.log(`✅ Released ratings for ${released} match(es).`);
  },
);
