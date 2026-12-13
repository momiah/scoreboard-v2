import { notificationTypes } from "courtchamps-shared";
import type { NotificationKey, NotificationVars } from "courtchamps-shared";
import type { Ladder, LadderMatch } from "courtchamps-shared/types";

import { buildNotification } from "./buildNotification";
import { sendNotification } from "./sendNotification";

const NOTIFICATIONS_PER_WAVE = 50;

/**
 * Sends one ladder notification to each player, in waves. `kind` makes the
 * notification id deterministic per ladder and player, so a resend overwrites
 * instead of duplicating.
 */
export const notifyLadderPlayers = async <K extends NotificationKey>({
  userIds,
  ladder,
  kind,
  key,
  vars,
  tab,
  data = {},
}: {
  userIds: string[];
  ladder: Pick<Ladder, "ladderId">;
  kind: string;
  key: K;
  vars: NotificationVars<K>;
  tab: string;
  data?: Record<string, unknown>;
}): Promise<void> => {
  const recipients = [...new Set(userIds.filter(Boolean))];
  for (
    let start = 0;
    start < recipients.length;
    start += NOTIFICATIONS_PER_WAVE
  ) {
    await Promise.all(
      recipients
        .slice(start, start + NOTIFICATIONS_PER_WAVE)
        .map(async (recipientId) =>
          sendNotification(
            await buildNotification({
              key,
              vars,
              recipientId,
              senderId: "system",
              type: notificationTypes.INFORMATION.LADDER.TYPE,
              data: { ladderId: ladder.ladderId, tab, ...data },
            }),
            { id: `${kind}-${ladder.ladderId}-${recipientId}` },
          ),
        ),
    );
  }
};

/** Where a notification about a match opens: a playoff match opens its tie on the Playoffs tab. */
export const ladderMatchNotificationTarget = (
  match: Pick<LadderMatch, "ladderMatchId" | "playoffTieId">,
): { tab: string; data: Record<string, unknown> } =>
  match.playoffTieId
    ? { tab: "Playoffs", data: { tieId: match.playoffTieId } }
    : { tab: "Schedule", data: { matchId: match.ladderMatchId } };
