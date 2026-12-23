import React, { useContext, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import styled from "styled-components/native";

import type { TeamStats } from "@shared/types";

import { UserContext } from "../../context/UserContext";
import {
  getLadderPlayerRating,
  getLadderTeamRating,
  type RatedProfile,
} from "../../helpers/playerRatings";
import { RatingCard, RatingPill } from "./RatingCard";

type LadderPlayer = {
  userId: string;
  matchResultLog?: string[];
  numberOfWins?: number;
  numberOfLosses?: number;
};

const useRatedProfiles = (userIds: string[]): (RatedProfile | null)[] | null => {
  const { getUserById } = useContext(UserContext);
  const key = userIds.join(",");
  const [profiles, setProfiles] = useState<(RatedProfile | null)[] | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all(key.split(",").filter(Boolean).map((id) => getUserById(id)))
      .then((loaded) => active && setProfiles(loaded as (RatedProfile | null)[]))
      .catch((error) => {
        console.error("Rating profiles failed to load:", error);
        if (active) setProfiles([]);
      });
    return () => {
      active = false;
    };
  }, [key, getUserById]);
  return profiles;
};

export const LadderPlayerRatingCard = ({
  ladderId,
  player,
}: {
  ladderId: string;
  player: LadderPlayer;
}) => {
  const profiles = useRatedProfiles([player.userId]);
  const rating = useMemo(
    () => (profiles ? getLadderPlayerRating(profiles[0], ladderId, player) : null),
    [profiles, ladderId, player],
  );
  return rating ? (
    <RatingCard title="Player Rating" scope="This ladder" rating={rating} testID="ladder-player-rating" />
  ) : null;
};

export const LadderTeamRatingCard = ({
  ladderId,
  team,
}: {
  ladderId: string;
  team: TeamStats;
}) => {
  const playerIds = team.playerIds ?? [];
  const profiles = useRatedProfiles(playerIds);
  const rating = useMemo(
    () => (profiles ? getLadderTeamRating(profiles, ladderId, team) : null),
    [profiles, ladderId, team],
  );
  const partnerRatings = useMemo(
    () =>
      profiles
        ? playerIds.map((userId, index) =>
            getLadderPlayerRating(profiles[index], ladderId, team),
          )
        : [],
    [profiles, playerIds, ladderId, team],
  );
  if (!rating) return null;
  return (
    <>
      <RatingCard
        title="Team Rating"
        scope="This pair, this ladder"
        rating={rating}
        testID="ladder-team-rating"
      />
      <PartnerRow>
        {(team.team ?? []).map((name, index) => (
          <View key={`${name}-${index}`} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <PartnerName>{name}</PartnerName>
            <RatingPill
              score={partnerRatings[index]?.overall ?? null}
              testID={`ladder-team-partner-rating-${index}`}
            />
          </View>
        ))}
      </PartnerRow>
    </>
  );
};

const PartnerRow = styled.View({
  flexDirection: "row",
  gap: 16,
  marginBottom: 8,
  alignSelf: "stretch",
});

const PartnerName = styled.Text({ color: "#aaa", fontSize: 12 });
