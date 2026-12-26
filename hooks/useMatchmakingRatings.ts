import { useContext, useEffect, useState } from "react";

import type { Rating } from "@shared";
import type { Ladder, LadderMatch } from "@shared/types";

import { LadderContext } from "../context/LadderContext";
import { UserContext } from "../context/UserContext";
import { getLadderPlayerRating, getLadderTeamRating } from "../helpers/playerRatings";

export type PosterRating = { label: string; rating: Rating };

export const useMatchmakingRatings = (
  ladder: Ladder,
  matches: LadderMatch[],
): Record<string, PosterRating> => {
  const { fetchLadderParticipants, fetchLadderTeams } = useContext(LadderContext);
  const { getUserById } = useContext(UserContext);
  const [ratings, setRatings] = useState<Record<string, PosterRating>>({});

  useEffect(() => {
    if (!matches.length) return;
    let active = true;
    const load = async () => {
      const doubles = matches.some((match) => match.teams?.length);
      const [participants, teams] = await Promise.all([
        doubles ? Promise.resolve([]) : fetchLadderParticipants(ladder.ladderId),
        doubles ? fetchLadderTeams(ladder.ladderId) : Promise.resolve([]),
      ]);
      const entries = await Promise.all(
        matches.map(async (match): Promise<[string, PosterRating]> => {
          const posterTeam = match.teams?.[0];
          if (posterTeam) {
            const stats = teams.find((team) => team.teamKey === posterTeam.teamKey);
            const profiles = await Promise.all(
              posterTeam.playerIds.map((id) => getUserById(id)),
            );
            return [
              match.ladderMatchId,
              {
                label: "Team rating",
                rating: getLadderTeamRating(profiles, ladder.ladderId, {
                  ...stats,
                  teamKey: posterTeam.teamKey,
                }),
              },
            ];
          }
          const stats = participants.find((player) => player.userId === match.createdBy);
          const profile = await getUserById(match.createdBy);
          return [
            match.ladderMatchId,
            {
              label: "Player rating",
              rating: getLadderPlayerRating(profile, ladder.ladderId, stats),
            },
          ];
        }),
      );
      if (active) setRatings(Object.fromEntries(entries));
    };
    load().catch((error) => console.error("[Matchmaking] Failed to load ratings:", error));
    return () => {
      active = false;
    };
  }, [ladder.ladderId, matches, fetchLadderParticipants, fetchLadderTeams, getUserById]);

  return ratings;
};
