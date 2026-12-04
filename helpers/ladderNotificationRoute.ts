import { LADDER_TEAM_ENTRY_NOTIFICATION_ACTION } from "@shared/types";

import { getPlayoffTieRoute } from "./playoffTieRoute";
import type { PlayoffTieRoute } from "./playoffTieRoute";

interface NotificationData {
  ladderId?: string;
  tieId?: string;
  tab?: string;
  action?: string;
}

export interface LadderTeamEntryRoute {
  name: "LadderTeamEntry";
  params: { ladderId: string };
}

/**
 * Where a ladder notification opens when it isn't the ladder itself: a
 * playoff tie, or the doubles team entry screen for a partner's share.
 */
export const getLadderNotificationRoute = (
  data: NotificationData | null | undefined,
): PlayoffTieRoute | LadderTeamEntryRoute | null => {
  const tieRoute = getPlayoffTieRoute(data);
  if (tieRoute) return tieRoute;
  return data?.ladderId && data.action === LADDER_TEAM_ENTRY_NOTIFICATION_ACTION
    ? { name: "LadderTeamEntry", params: { ladderId: data.ladderId } }
    : null;
};
