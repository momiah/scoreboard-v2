import React from "react";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import type { Ladder } from "@shared/types";
import { getLadderLocation } from "@shared/helpers";
import { formatDate } from "../../helpers/dateTimeUtils";
import UserRoleTag from "../UserRoleTag";

const seasonDates = (ladder: Ladder): string => {
  const starts = formatDate(ladder.seasonStartsAt as never, undefined, "D MMM");
  const playoffs = formatDate(ladder.playoffStartsAt as never, undefined, "D MMM YYYY");
  return starts && playoffs ? `${starts} – ${playoffs}` : starts || playoffs;
};

/** The ladder's name, location and season over its hero image, with the Participant tag once the user is in it. */
const LadderHeroDetails: React.FC<{ ladder: Ladder; isParticipant: boolean }> = ({ ladder, isParticipant }) => {
  const location = getLadderLocation(ladder);
  const season = seasonDates(ladder);
  return (
    <Details testID="ladder-hero-details">
      <Name numberOfLines={2} testID="ladder-hero-name">
        {ladder.name}
      </Name>
      {!!location && (
        <MetaRow>
          <Ionicons name="location" size={13} color="#9fb8c8" />
          <Meta numberOfLines={1} testID="ladder-hero-location">
            {location}
          </Meta>
        </MetaRow>
      )}
      {!!season && (
        <MetaRow>
          <Ionicons name="calendar-outline" size={13} color="#9fb8c8" />
          <Meta numberOfLines={1} testID="ladder-hero-season">
            Season {season}
          </Meta>
        </MetaRow>
      )}
      {isParticipant && (
        <ParticipantSlot>
          <UserRoleTag userRole="participant" testID="ladder-hero-participant" />
        </ParticipantSlot>
      )}
    </Details>
  );
};

export default LadderHeroDetails;

const Details = styled.View({
  flex: 1,
  justifyContent: "center",
  gap: 4,
  paddingRight: 12,
});

const ParticipantSlot = styled.View({
  alignSelf: "flex-start",
  marginTop: 6,
});

const Name = styled.Text({
  color: "#ffffff",
  fontSize: 22,
  fontWeight: "bold",
  textShadowColor: "rgba(0, 0, 0, 0.6)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
});

const MetaRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 5,
});

const Meta = styled.Text({
  color: "#c9d6e3",
  fontSize: 13,
  flexShrink: 1,
});
