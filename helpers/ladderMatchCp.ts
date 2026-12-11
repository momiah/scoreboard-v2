import { normalizeTeamKey, roundLadderCp } from "@shared/helpers";
import type { Game, LadderGameCp, LadderMatch } from "@shared/types";

const sideKey = (game: Game, userId: string): string | null => {
  const team = [game.team1, game.team2].find(
    (side) =>
      side?.player1?.userId === userId || side?.player2?.userId === userId,
  );
  if (!team) return null;
  const ids = [team.player1?.userId, team.player2?.userId].filter(
    (id): id is string => !!id,
  );
  return ids.length > 1 ? normalizeTeamKey(ids) : userId;
};

/** The user's side's CP for a scored ladder game, or null before it is scored. */
export const getUserGameCp = (
  game: Game | null | undefined,
  userId: string | undefined,
): LadderGameCp | null => {
  if (!game?.cpBreakdown || !userId) return null;
  const key = sideKey(game, userId);
  return (key && game.cpBreakdown[key]) || null;
};

/**
 * The CP the user's side took from a completed match: every scored game plus
 * the bounty when they won it. Null when no game carries a breakdown.
 */
export const getUserLadderMatchCp = (
  match: LadderMatch,
  userId: string | undefined,
  won: boolean,
): number | null => {
  if (!userId) return null;
  const scored = (match.games ?? []).filter((game) =>
    getUserGameCp(game, userId),
  );
  if (!scored.length) return null;
  const gamesCp = scored.reduce(
    (sum, game) => sum + (getUserGameCp(game, userId)?.finalXp ?? 0),
    0,
  );
  const key = sideKey(scored[0], userId);
  const bounty = won && key ? (match.matchBonuses?.bountyXp?.[key] ?? 0) : 0;
  return roundLadderCp(gamesCp + bounty);
};

export const formatSignedCp = (cp: number): string =>
  `${cp < 0 ? "−" : "+"}${roundLadderCp(Math.abs(cp))}`;
