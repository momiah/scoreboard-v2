import { useCallback, useContext } from "react";

import { notificationTypes } from "@shared";
import type { NotificationKey, NotificationVars } from "@shared";
import type { LadderMatch } from "@shared/types";
import { UserContext } from "../context/UserContext";
import { buildNotification } from "../helpers/notifications/buildNotification";

export type MatchNotification<K extends NotificationKey = NotificationKey> = {
  key: K;
  vars: NotificationVars<K>;
};

export const useNotifyMatchPlayers = () => {
  const { currentUser, sendNotification } = useContext(UserContext);
  const userId: string | undefined = currentUser?.userId;

  return useCallback(
    async <K extends NotificationKey>(
      recipientIds: string[] | undefined,
      { key, vars }: MatchNotification<K>,
      { ladderId, match }: { ladderId: string; match: LadderMatch },
    ) => {
      await Promise.all(
        (recipientIds ?? [])
          .filter((recipientId) => recipientId && recipientId !== userId)
          .map((recipientId) =>
            buildNotification({
              key,
              vars,
              recipientId,
              senderId: userId,
              type: notificationTypes.INFORMATION.LADDER.TYPE,
              data: match.playoffTieId
                ? { ladderId, tieId: match.playoffTieId, tab: "Playoffs" }
                : { ladderId, matchId: match.ladderMatchId, tab: "Schedule" },
            })
              .then(sendNotification)
              .catch((error: unknown) =>
                console.error("Error sending match notification:", error),
              ),
          ),
      );
    },
    [sendNotification, userId],
  );
};
