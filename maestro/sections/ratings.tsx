import React from "react";
import { SeedButton } from "../harness/HarnessButton";
import {
  cleanupRatingTestData,
  seedMatchRating,
  seedProfileRating,
} from "../seeds/ratings/seedMatchRatings";
import type { HarnessSection, HarnessSectionProps } from "./types";

const RatingButtons = ({ currentUser }: HarnessSectionProps) => (
  <>
    <SeedButton
      id="maestro-seed-rating-open"
      label="Rating: Open"
      run={() => seedMatchRating({ testUser: currentUser, stage: "open" })}
    />
    <SeedButton
      id="maestro-seed-rating-opponent-rated"
      label="Rating: Opponent Rated"
      run={() => seedMatchRating({ testUser: currentUser, stage: "opponentRated" })}
    />
    <SeedButton
      id="maestro-seed-rating-closed"
      label="Rating: Closed"
      run={() => seedMatchRating({ testUser: currentUser, stage: "closed" })}
    />
    <SeedButton
      id="maestro-seed-rating-doubles-open"
      label="Rating: Doubles Open"
      run={() =>
        seedMatchRating({ testUser: currentUser, stage: "open", format: "doubles" })
      }
    />
    <SeedButton
      id="maestro-seed-rating-profile"
      label="Rating: Profile"
      run={() => seedProfileRating({ testUser: currentUser })}
    />
    <SeedButton
      id="maestro-cleanup-rating-test-data"
      label="Clean Rating Data"
      success="Cleaned up"
      failure="Cleanup failed"
      run={() => cleanupRatingTestData({ testUser: currentUser })}
    />
  </>
);

const ratings: HarnessSection = {
  id: "ratings",
  Buttons: RatingButtons,
  cleanup: ({ testUser }) => cleanupRatingTestData({ testUser }),
};

export default ratings;
