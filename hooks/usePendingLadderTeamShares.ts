import { useCallback, useContext, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";

import { UserContext } from "../context/UserContext";
import { fetchPendingLadderTeamShares } from "./useLadderEntryPayment";
import type { PendingLadderTeamShare } from "./useLadderEntryPayment";

/** Doubles ladders where the user's partner has paid and the user still owes their share; reloads on focus. */
export const usePendingLadderTeamShares = (): PendingLadderTeamShare[] => {
  const { currentUser } = useContext(UserContext);
  const userId = currentUser?.userId as string | undefined;
  const [shares, setShares] = useState<PendingLadderTeamShare[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!userId) {
        setShares([]);
        return undefined;
      }
      fetchPendingLadderTeamShares().then((loaded) => {
        if (active) setShares(loaded);
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  return shares;
};
