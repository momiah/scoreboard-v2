import type * as admin from "firebase-admin";
import { COLLECTION_NAMES, COMPETITION_TYPES } from "courtchamps-shared";

/**
 * The doc whose game array holds a game's videoCount: the ladder match for
 * ladder games, otherwise the league or tournament. Null for a ladder game
 * without a match id.
 */
export const gameVideoContainerRef = (
  db: admin.firestore.Firestore,
  {
    competitionType,
    competitionId,
    matchId,
  }: { competitionType: unknown; competitionId: string; matchId?: unknown },
): admin.firestore.DocumentReference | null => {
  if (competitionType === COMPETITION_TYPES.LADDER) {
    return typeof matchId === "string" && matchId
      ? db
          .collection("ladders")
          .doc(competitionId)
          .collection("ladderMatches")
          .doc(matchId)
      : null;
  }
  return db
    .collection(
      competitionType === COMPETITION_TYPES.TOURNAMENT
        ? COLLECTION_NAMES.tournaments
        : COLLECTION_NAMES.leagues,
    )
    .doc(competitionId);
};
