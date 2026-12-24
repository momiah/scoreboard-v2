import {
  collectionGroup,
  getCountFromServer,
  query,
  where,
} from "firebase/firestore";

import { db } from "./firebase.config";
import { LADDER_MATCH_STATUS } from "@shared";

/** Completed ladder matches a player has played across every ladder. */
export const fetchLadderMatchesPlayed = async (userId: string): Promise<number> => {
  const snapshot = await getCountFromServer(
    query(
      collectionGroup(db, "ladderMatches"),
      where("participants", "array-contains", userId),
      where("matchStatus", "==", LADDER_MATCH_STATUS.COMPLETED),
    ),
  );
  return snapshot.data().count;
};
