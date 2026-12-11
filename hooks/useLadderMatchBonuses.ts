import { useCallback, useContext, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { LADDER_MATCH_STATUS, LADDER_TYPE } from "@shared";
import { getLadderMatchBonuses } from "@shared/helpers";
import type { LadderMatchBonuses } from "@shared/helpers";
import type {
  Ladder,
  LadderMatch,
  ScoreboardProfile,
  TeamStats,
} from "@shared/types";

import { LadderContext } from "../context/LadderContext";
import { teamMemberIds } from "../helpers/ladderTeamMembership";

type Entrant = Pick<ScoreboardProfile, "homeCourt" | "matchResultLog">;

interface Entrants {
  byKey: Map<string, Entrant>;
  own: Entrant | null;
}

const EMPTY: Entrants = { byKey: new Map(), own: null };

const OPEN_STATUSES: string[] = [
  LADDER_MATCH_STATUS.POSTED,
  LADDER_MATCH_STATUS.ACCEPTED,
];

/** True when a match still has a long-distance or bounty bonus to show. */
export const hasLadderMatchBonus = (
  bonuses: LadderMatchBonuses | null | undefined,
): bonuses is LadderMatchBonuses =>
  !!bonuses && (bonuses.distanceMultiplier > 0 || bonuses.bountyXp > 0);

export const buildEntrants = (
  isDoubles: boolean,
  userId: string | undefined,
  list: (ScoreboardProfile | TeamStats)[],
): Entrants => {
  if (isDoubles) {
    const teams = list as TeamStats[];
    return {
      byKey: new Map(teams.map((team) => [team.teamKey ?? "", team])),
      own:
        teams.find((team) =>
          userId ? teamMemberIds(team).includes(userId) : false,
        ) ?? null,
    };
  }
  const players = list as ScoreboardProfile[];
  return {
    byKey: new Map(players.map((player) => [player.userId ?? "", player])),
    own: players.find((player) => player.userId === userId) ?? null,
  };
};

const opponentKey = (
  match: LadderMatch,
  isDoubles: boolean,
  userId: string,
): string | undefined => {
  if (isDoubles) {
    return match.teams?.find((team) => !team.playerIds.includes(userId))
      ?.teamKey;
  }
  return match.participants.find((id) => id !== userId);
};

const recordedBonuses = (
  match: LadderMatch,
  isDoubles: boolean,
  userId: string,
): LadderMatchBonuses | null => {
  const record = match.matchBonuses;
  if (!record) return null;
  const ownKey = isDoubles
    ? match.teams?.find((team) => team.playerIds.includes(userId))?.teamKey
    : userId;
  const bonuses = {
    distanceMiles: record.distanceMiles,
    distanceMultiplier: record.distanceMultiplier,
    bountyXp: (ownKey && record.bountyXp[ownKey]) || 0,
  };
  return hasLadderMatchBonus(bonuses) ? bonuses : null;
};

export const getMatchBonusesForUser = (
  match: LadderMatch,
  isDoubles: boolean,
  userId: string | undefined,
  entrants: Entrants,
): LadderMatchBonuses | null => {
  if (!userId || match.playoffTieId) return null;
  if (match.matchStatus === LADDER_MATCH_STATUS.COMPLETED) {
    return recordedBonuses(match, isDoubles, userId);
  }
  if (!OPEN_STATUSES.includes(match.matchStatus)) return null;
  const key = opponentKey(match, isDoubles, userId);
  const opponent = key ? entrants.byKey.get(key) : undefined;
  if (!entrants.own || !opponent) return null;
  const bonuses = getLadderMatchBonuses({
    homeCourt: entrants.own.homeCourt,
    opponentHomeCourt: opponent.homeCourt,
    opponentMatchResultLog: opponent.matchResultLog,
  });
  return hasLadderMatchBonus(bonuses) ? bonuses : null;
};

/**
 * The long-distance and bounty bonuses the current user would earn by beating
 * the opponent in each open match of this ladder (refreshed on focus), or the
 * ones a completed match was played for.
 */
export const useLadderMatchBonuses = (
  ladder: Pick<Ladder, "ladderId" | "ladderType">,
  userId: string | undefined,
) => {
  const { fetchLadderParticipants, fetchLadderTeams } =
    useContext(LadderContext);
  const isDoubles = ladder.ladderType === LADDER_TYPE.DOUBLES;
  const [entrants, setEntrants] = useState<Entrants>(EMPTY);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = isDoubles ? fetchLadderTeams : fetchLadderParticipants;
      load(ladder.ladderId)
        .then((list: (ScoreboardProfile | TeamStats)[]) => {
          if (live) setEntrants(buildEntrants(isDoubles, userId, list));
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [
      fetchLadderParticipants,
      fetchLadderTeams,
      isDoubles,
      ladder.ladderId,
      userId,
    ]),
  );

  return useMemo(
    () => (match: LadderMatch) =>
      getMatchBonusesForUser(match, isDoubles, userId, entrants),
    [entrants, isDoubles, userId],
  );
};
