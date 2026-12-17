import { COMPETITION_TYPES } from "@shared";
import { trophies, medals, ladders } from "../mockImages";

export type PlacementIconSet = "trophy" | "ladder" | "medal";

export const getPlacementIconSet = (competitionType: string): PlacementIconSet =>
  competitionType === COMPETITION_TYPES.LEAGUE
    ? "trophy"
    : competitionType === COMPETITION_TYPES.LADDER
      ? "ladder"
      : "medal";

const IMAGES: Record<PlacementIconSet, number[]> = { trophy: trophies, ladder: ladders, medal: medals };

/** The 1st–4th place images for a competition: league trophies, ladder trophies or tournament medals. */
export const getPlacementImages = (competitionType: string): number[] =>
  IMAGES[getPlacementIconSet(competitionType)];
