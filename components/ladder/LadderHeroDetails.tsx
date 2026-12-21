import React from "react";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import type { Ladder } from "@shared/types";
import { getLadderLocation } from "@shared/helpers";
import { formatDate } from "../../helpers/dateTimeUtils";

const GREEN = "#47d585";

const seasonDates = (ladder: Ladder): string => {
  const starts = formatDate(ladder.seasonStartsAt as never, undefined, "D MMM");
  const playoffs = formatDate(ladder.playoffStartsAt as never, undefined, "D MMM YYYY");
  return starts && playoffs ? `${starts} – ${playoffs}` : starts || playoffs;
};

/** The ladder's name, location and season over its hero image, with a tick pill once the user is in it. */
const LadderHeroDetails: React.FC<{ ladder: Ladder; isParticipant: boolean }> = ({
  ladder,
  isParticipant,
}) => {
  const location = getLadderLocation(ladder);
  const season = seasonDates(ladder);
  return (
    <Details testID="ladder-hero-details">
      {isParticipant && (
        <JoinedPill>
          <Ionicons name="checkmark-circle" size={13} color={GREEN} />
          <JoinedText testID="ladder-hero-joined">You&apos;re in</JoinedText>
        </JoinedPill>
      )}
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
    </Details>
  );
};

export default LadderHeroDetails;

const Details = styled.View({
  flex: 1,
  gap: 4,
  paddingRight: 12,
});

const JoinedPill = styled.View({
  alignSelf: "flex-start",
  flexDirection: "row",
  alignItems: "center",
  gap: 4,
  paddingVertical: 5,
  paddingHorizontal: 9,
  borderRadius: 9,
  borderWidth: 1,
  borderColor: "rgba(71, 213, 133, 0.4)",
  backgroundColor: "rgba(71, 213, 133, 0.14)",
  marginBottom: 4,
});

const JoinedText = styled.Text({
  color: GREEN,
  fontSize: 11.5,
  fontWeight: "bold",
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
