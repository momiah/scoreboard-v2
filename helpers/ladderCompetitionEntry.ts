import {
  LADDER_MATCH_STATUS,
  LADDER_STATUS,
  getReportableLadderGameId,
  teamUserIds,
} from "@shared";
import {
  sortLadderParticipantsByPlacement,
  sortLadderTeamsByPlacement,
} from "@shared/helpers/getRankInCompetition";
import type {
  Game,
  Ladder,
  LadderMatch,
  ScoreboardProfile,
  TeamStats,
} from "@shared/types";

import { getMatchStart } from "./ladderMatchTime";
import { getMyScheduleMatches } from "./ladderScheduleMatches";
import { teamMemberIds } from "./ladderTeamMembership";

export const LADDER_PENDING_GLOW = "#FFA500";
export const LADDER_PLAYABLE_GLOW = "#00A2FF";

const isPending = (game: Game): boolean =>
  game.approvalStatus === "pending" || game.approvalStatus === "Pending";

export const isLadderGameAwaitingUser = (
  game: Game,
  userId: string,
): boolean => {
  if (!userId || !isPending(game)) return false;
  const userSide = teamUserIds(game, "Team 1").includes(userId)
    ? "Team 1"
    : teamUserIds(game, "Team 2").includes(userId)
      ? "Team 2"
      : null;
  if (!userSide) return false;
  return !teamUserIds(game, userSide).includes(game.reporter);
};

export interface LadderTarget {
  id: string;
  awaitingApproval: boolean;
  matchDate?: string;
}

export const getLadderMatchTargetGame = (
  match: LadderMatch,
  userId: string,
): LadderTarget | null => {
  if (match.matchStatus !== LADDER_MATCH_STATUS.ACCEPTED) return null;
  const games = match.games ?? [];
  const awaiting = games.find((game) => isLadderGameAwaitingUser(game, userId));
  if (awaiting) return { id: awaiting.gameId, awaitingApproval: true };
  const reportable = getReportableLadderGameId(
    games,
    match.bestOf ?? games.length,
  );
  return reportable ? { id: reportable, awaitingApproval: false } : null;
};

const startMs = (match: LadderMatch): number =>
  getMatchStart(match)?.getTime() ?? Number.MAX_SAFE_INTEGER;

export const getLadderScheduleTarget = (
  matches: LadderMatch[],
  userId: string,
): LadderTarget | null => {
  const open = getMyScheduleMatches(matches, userId)
    .filter((match) => match.matchStatus === LADDER_MATCH_STATUS.ACCEPTED)
    .sort((first, second) => startMs(first) - startMs(second));
  const awaiting = open.find((match) =>
    (match.games ?? []).some((game) => isLadderGameAwaitingUser(game, userId)),
  );
  if (awaiting) return { id: awaiting.ladderMatchId, awaitingApproval: true };
  const next = open[0];
  return next
    ? {
        id: next.ladderMatchId,
        awaitingApproval: false,
        matchDate: next.matchDate,
      }
    : null;
};

export interface LadderStanding {
  wins: number;
  rank: number;
}

export const findLadderStanding = (
  entrants: { participants?: ScoreboardProfile[]; teams?: TeamStats[] },
  userId: string,
): LadderStanding | null => {
  if (entrants.teams) {
    const team = entrants.teams.find((t) => teamMemberIds(t).includes(userId));
    if (!team) return null;
    const rank =
      sortLadderTeamsByPlacement(entrants.teams).findIndex(
        (t) => t.teamKey === team.teamKey,
      ) + 1;
    return { wins: team.numberOfWins ?? 0, rank };
  }
  const participant = (entrants.participants ?? []).find(
    (p) => p.userId === userId,
  );
  if (!participant) return null;
  const rank =
    sortLadderParticipantsByPlacement(entrants.participants ?? []).findIndex(
      (p) => p.userId === userId,
    ) + 1;
  return { wins: participant.numberOfWins ?? 0, rank };
};

export interface LadderCompetitionSummary {
  completedMatches: number;
  pendingApprovalCount: number;
  target: LadderTarget | null;
  lastActivity: Date | null;
  isFinished: boolean;
}

const toDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  const maybe = value as { toDate?: () => Date };
  if (typeof maybe.toDate === "function") return maybe.toDate();
  const parsed = new Date(value as string);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const latest = (values: unknown[]): Date | null =>
  values
    .map(toDate)
    .filter((date): date is Date => !!date)
    .sort((first, second) => second.getTime() - first.getTime())[0] ?? null;

export const summariseLadderForUser = (
  ladder: Ladder,
  matches: LadderMatch[],
  userId: string,
): LadderCompetitionSummary => {
  const userMatches = matches.filter((match) =>
    match.participants.includes(userId),
  );
  const pendingApprovalCount = userMatches.reduce(
    (count, match) =>
      count +
      (match.games ?? []).filter((game) =>
        isLadderGameAwaitingUser(game, userId),
      ).length,
    0,
  );
  return {
    completedMatches: userMatches.filter(
      (match) => match.matchStatus === LADDER_MATCH_STATUS.COMPLETED,
    ).length,
    pendingApprovalCount,
    target: getLadderScheduleTarget(matches, userId),
    lastActivity: latest([
      ...userMatches.map((match) => match.lastUpdated),
      ...userMatches.map((match) => match.createdAt),
      ladder.seasonStartedAt,
      ladder.createdAt,
    ]),
    isFinished:
      ladder.status === LADDER_STATUS.COMPLETED ||
      ladder.status === LADDER_STATUS.CANCELLED,
  };
};
