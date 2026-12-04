import {
  LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION,
  LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
} from "@shared/types";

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

export interface PrizeBankDetailsRoute {
  name: "PrizeBankDetails";
  params: undefined;
}

/**
 * Where a ladder notification opens when it isn't the ladder itself: a
 * playoff tie, the doubles team entry screen for a partner's share, or the
 * bank details screen for a winner whose cash prize is waiting.
 */
export const getLadderNotificationRoute = (
  data: NotificationData | null | undefined,
): PlayoffTieRoute | LadderTeamEntryRoute | PrizeBankDetailsRoute | null => {
  const tieRoute = getPlayoffTieRoute(data);
  if (tieRoute) return tieRoute;
  if (data?.action === LADDER_PRIZE_BANK_DETAILS_NOTIFICATION_ACTION) {
    return { name: "PrizeBankDetails", params: undefined };
  }
  return data?.ladderId && data.action === LADDER_TEAM_ENTRY_NOTIFICATION_ACTION
    ? { name: "LadderTeamEntry", params: { ladderId: data.ladderId } }
    : null;
};
