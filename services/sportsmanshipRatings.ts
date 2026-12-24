import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { db } from "./firebase.config";
import { SPORTSMANSHIP_RATINGS_SUBCOLLECTION } from "@shared";
import type { SportsmanshipRatingSubmission, SportsmanshipTag } from "@shared";
import type { LadderMatch } from "@shared/types";

const LADDERS = "ladders";
const LADDER_MATCHES = "ladderMatches";

const ratingsPath = (ladderId: string, matchId: string) =>
  collection(db, LADDERS, ladderId, LADDER_MATCHES, matchId, SPORTSMANSHIP_RATINGS_SUBCOLLECTION);

const toSubmission = (id: string, data: Record<string, unknown>): SportsmanshipRatingSubmission => ({
  fromUserId: id,
  stars: data.stars as number,
  tags: (data.tags as SportsmanshipTag[] | undefined) ?? [],
  createdAt: data.createdAt as SportsmanshipRatingSubmission["createdAt"],
});

export const fetchLadderMatch = async (
  ladderId: string,
  matchId: string,
): Promise<LadderMatch | null> => {
  const snap = await getDoc(doc(db, LADDERS, ladderId, LADDER_MATCHES, matchId));
  return snap.exists() ? ({ ...snap.data(), ladderMatchId: snap.id } as LadderMatch) : null;
};

export const fetchUserSportsmanshipRating = async ({
  ladderId,
  matchId,
  userId,
}: {
  ladderId: string;
  matchId: string;
  userId: string;
}): Promise<SportsmanshipRatingSubmission | null> => {
  const snap = await getDoc(doc(ratingsPath(ladderId, matchId), userId));
  return snap.exists() ? toSubmission(snap.id, snap.data()) : null;
};

/** Every rating on the match, or null while they are still hidden from this player. */
export const fetchUnlockedSportsmanshipRatings = async (
  ladderId: string,
  matchId: string,
): Promise<SportsmanshipRatingSubmission[] | null> => {
  try {
    const snap = await getDocs(ratingsPath(ladderId, matchId));
    return snap.docs.map((d) => toSubmission(d.id, d.data()));
  } catch (error) {
    if ((error as { code?: string }).code === "permission-denied") return null;
    throw error;
  }
};

export const submitSportsmanshipRating = async ({
  ladderId,
  matchId,
  userId,
  stars,
  tags,
}: {
  ladderId: string;
  matchId: string;
  userId: string;
  stars: number;
  tags: SportsmanshipTag[];
}): Promise<void> => {
  await setDoc(doc(ratingsPath(ladderId, matchId), userId), {
    stars,
    tags,
    createdAt: serverTimestamp(),
  });
};
