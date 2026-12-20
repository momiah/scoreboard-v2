import { getPlayerRating, getTeamRating } from "@shared";
import type { Rating, SportsmanshipRecord, SportsmanshipTag } from "@shared";
import type { ConductRecord } from "@shared/types";

export type RatedProfile = {
  userId?: string;
  conduct?: ConductRecord;
  sportsmanship?: SportsmanshipRecord;
};

type LadderRecord = {
  matchResultLog?: string[];
  numberOfWins?: number;
  numberOfLosses?: number;
};

export const ladderMatchesPlayed = (stats: LadderRecord | null | undefined): number =>
  stats?.matchResultLog?.length ?? (stats?.numberOfWins ?? 0) + (stats?.numberOfLosses ?? 0);

export const getGlobalPlayerRating = (
  profile: RatedProfile | null | undefined,
  matchesPlayed: number,
  now = new Date(),
): Rating =>
  getPlayerRating({
    history: profile?.conduct?.history,
    ratings: profile?.sportsmanship?.history,
    matchesPlayed,
    now,
  });

export const getLadderPlayerRating = (
  profile: RatedProfile | null | undefined,
  ladderId: string,
  stats: LadderRecord | null | undefined,
  now = new Date(),
): Rating =>
  getPlayerRating({
    history: profile?.conduct?.history,
    ratings: profile?.sportsmanship?.history,
    ladderId,
    matchesPlayed: ladderMatchesPlayed(stats),
    now,
  });

export const getLadderTeamRating = (
  profiles: (RatedProfile | null | undefined)[],
  ladderId: string,
  team: LadderRecord & { teamKey: string },
  now = new Date(),
): Rating =>
  getTeamRating({
    histories: profiles.map((profile) => profile?.conduct?.history),
    ratings: profiles.map((profile) => profile?.sportsmanship?.history),
    ladderId,
    teamKey: team.teamKey,
    matchesPlayed: ladderMatchesPlayed(team),
    now,
  });

/** How often opponents picked each tag in the rating window, most picked first. */
export const countSportsmanshipTags = (
  profile: RatedProfile | null | undefined,
  tags: readonly SportsmanshipTag[],
  since: Date,
): { tag: SportsmanshipTag; count: number }[] => {
  const wanted = new Set<string>(tags);
  const counts = new Map<SportsmanshipTag, number>();
  for (const rating of profile?.sportsmanship?.history ?? []) {
    const at = rating.at as Date | string | { toDate: () => Date };
    const ms =
      typeof at === "object" && at && "toDate" in at ? at.toDate().getTime() : new Date(at).getTime();
    if (!Number.isFinite(ms) || ms < since.getTime()) continue;
    for (const tag of rating.tags ?? []) {
      if (wanted.has(tag)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);
};
