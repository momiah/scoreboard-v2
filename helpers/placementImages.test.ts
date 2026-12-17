import { COMPETITION_TYPES } from "@shared";
import { ladders, medals, trophies } from "../mockImages";
import { getPlacementIconSet, getPlacementImages } from "./placementImages";

describe("getPlacementImages", () => {
  it("gives leagues trophies, ladders ladder trophies and tournaments medals", () => {
    expect(getPlacementImages(COMPETITION_TYPES.LEAGUE)).toBe(trophies);
    expect(getPlacementImages(COMPETITION_TYPES.LADDER)).toBe(ladders);
    expect(getPlacementImages(COMPETITION_TYPES.TOURNAMENT)).toBe(medals);
    expect(getPlacementIconSet(COMPETITION_TYPES.LADDER)).toBe("ladder");
  });
});
