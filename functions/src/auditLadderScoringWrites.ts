import { onDocumentUpdatedWithAuthContext } from "firebase-functions/v2/firestore";

import type { LadderMatch } from "courtchamps-shared/types";

/** Match fields that only the ladder callables and scheduled jobs should write. */
export const LADDER_SERVER_ONLY_MATCH_FIELDS = [
  "games",
  "checkIn",
  "arrivals",
  "completedAt",
  "matchBonuses",
  "meetingNumber",
  "gameReportedAt",
  "noShowReported",
] as const;

const SERVER_AUTH_TYPES = ["service_account", "system"];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The server-only fields a write changed, plus a move to `completed`. */
export const getServerOnlyChanges = (
  before: Partial<LadderMatch> | undefined,
  after: Partial<LadderMatch> | undefined,
): string[] => {
  const was = (before ?? {}) as Record<string, unknown>;
  const now = (after ?? {}) as Record<string, unknown>;
  const changed: string[] = LADDER_SERVER_ONLY_MATCH_FIELDS.filter(
    (field) => !same(was[field], now[field]),
  );
  if (before?.matchStatus !== after?.matchStatus && after?.matchStatus === "completed") {
    changed.push("matchStatus");
  }
  return changed;
};

/**
 * Temporary, log-only: during the switch to server-side scoring, counts ladder
 * match writes from app clients that still touch scoring or check-in fields.
 * The rules step waits until these stop. Removed once the rules are live.
 */
export const auditLadderScoringWrites = onDocumentUpdatedWithAuthContext(
  "ladders/{ladderId}/ladderMatches/{matchId}",
  async (event) => {
    if (SERVER_AUTH_TYPES.includes(event.authType)) return;
    const changed = getServerOnlyChanges(
      event.data?.before.data() as Partial<LadderMatch> | undefined,
      event.data?.after.data() as Partial<LadderMatch> | undefined,
    );
    if (changed.length === 0) return;
    console.warn("ladder-client-scoring-write", {
      ladderId: event.params.ladderId,
      matchId: event.params.matchId,
      authType: event.authType,
      authId: event.authId ?? null,
      fields: changed,
    });
  },
);
