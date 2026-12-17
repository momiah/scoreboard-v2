// functions/helpers/autoApproveHelpers.ts
import { Game } from "courtchamps-shared/types";
import { notificationTypes } from "courtchamps-shared";
import { LEAGUE_AUTO_APPROVE_HOURS } from "courtchamps-shared/helpers";
import * as admin from "firebase-admin";
import moment from "moment-timezone";

const TIMEZONE = "Europe/London";

const isTimestampLike = (v: unknown): v is { toDate: () => Date } =>
  typeof (v as { toDate?: unknown })?.toDate === "function";

export const toMomentTimezone = (
  value: admin.firestore.Timestamp | Date | string,
) => {
  if (isTimestampLike(value)) return moment.tz(value.toDate(), TIMEZONE);
  return moment.tz(value, TIMEZONE);
};

export { getGamePlayerIds } from "courtchamps-shared/helpers";

// Counted from the report (a tournament game is created with its fixtures,
// long before anyone reports it); a ladder passes the time its game was
// reported on the match.
export const isDueForAutoApproval = (
  game: Game,
  reportedAt?: admin.firestore.Timestamp | Date | string | null,
): boolean => {
  const startedAt = reportedAt ?? game.reportedAt ?? game.createdAt;
  if (!startedAt) return false;
  const reportedMoment = toMomentTimezone(startedAt);
  if (!reportedMoment.isValid()) return false;
  const hoursSinceReport = moment
    .tz(TIMEZONE)
    .diff(reportedMoment, "hours", true);
  return (
    game.approvalStatus?.toLowerCase() === "pending" &&
    hoursSinceReport >= LEAGUE_AUTO_APPROVE_HOURS &&
    (game.numberOfDeclines || 0) === 0
  );
};

export const markGameApproved = (game: Game): Game => ({
  ...game,
  approvers: [
    ...(game.approvers || []),
    { userId: "system", username: "AutoApproval" },
  ],
  approvalStatus: notificationTypes.RESPONSE.APPROVED_GAME,
  autoApproved: true,
  autoApprovedAt: admin.firestore.Timestamp.now().toDate(),
});
