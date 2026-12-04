import React from "react";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import {
  LADDER_MIN_ENTRANTS_TO_START,
  LADDER_SEASON_EXTENSION_DAYS,
  getLadderEntrantNoun,
  getLadderEntrantsNeededToStart,
  getLadderEntrantsToStart,
  isFillUpLadder,
} from "@shared/helpers";
import type { Ladder } from "@shared/types";

import { formatSeasonStart } from "../../helpers/ladderPhases";
import LadderFillUpProgress from "../ladder/LadderFillUpProgress";
import { shareLadder } from "../../helpers/ladderPreRegistrationDisplay";

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

export const getPreSeasonNoticeTitle = (ladder: Ladder): string => {
  if (isFillUpLadder(ladder)) {
    const noun = getLadderEntrantNoun(ladder.ladderType);
    return `Starts when ${getLadderEntrantsToStart(ladder)} ${noun}s join`;
  }
  return `${ladder.seasonExtendedAt ? "Season start moved back" : "Season starts"} ${formatSeasonStart(ladder)}`;
};

export const getPreSeasonNoticeBody = (ladder: Ladder): string => {
  const noun = getLadderEntrantNoun(ladder.ladderType);
  const needed = getLadderEntrantsNeededToStart(
    ladder.participantCount ?? 0,
    ladder,
  );
  if (needed === 0) {
    return `Enough ${noun}s have joined. Matches open when the season starts.`;
  }
  const outcome = ladder.seasonExtendedAt
    ? "the ladder will be cancelled and any entry fees refunded in full"
    : `the season start moves back ${LADDER_SEASON_EXTENSION_DAYS} days`;
  return `${plural(needed, `more ${noun}`)} needed to start. If fewer than ${LADDER_MIN_ENTRANTS_TO_START} ${noun}s have joined by then, ${outcome}.`;
};

const LadderPreSeasonNotice: React.FC<{ ladder: Ladder }> = ({ ladder }) => {
  const fillUp = isFillUpLadder(ladder);
  return (
    <Card testID="ladder-preseason-notice">
      {fillUp ? (
        <>
          <InviteButton
            testID="ladder-fill-up-invite"
            onPress={() => shareLadder(ladder)}
          >
            <Ionicons name="share-social-outline" size={16} color="#ffffff" />
            <InviteText>Invite Players</InviteText>
          </InviteButton>
          <LadderFillUpProgress
            ladder={ladder}
            testID="ladder-fill-up-progress"
            caption={getPreSeasonNoticeTitle(ladder)}
            captionTestID="ladder-preseason-title"
          />
        </>
      ) : (
        <>
          <TitleRow>
            <Ionicons name="calendar-outline" size={18} color="#00A2FF" />
            <Title testID="ladder-preseason-title">
              {getPreSeasonNoticeTitle(ladder)}
            </Title>
          </TitleRow>
          <Body testID="ladder-preseason-body">
            {getPreSeasonNoticeBody(ladder)}
          </Body>
        </>
      )}
    </Card>
  );
};

export default LadderPreSeasonNotice;

const Card = styled.View({
  paddingVertical: 8,
  gap: 14,
  marginBottom: 20,
});

const InviteButton = styled.TouchableOpacity({
  alignSelf: "flex-end",
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  paddingVertical: 8,
  paddingHorizontal: 14,
  borderRadius: 10,
  backgroundColor: "#00A2FF",
});

const InviteText = styled.Text({
  color: "#ffffff",
  fontSize: 13,
  fontWeight: "bold",
});

const TitleRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
});

const Title = styled.Text({
  color: "#ffffff",
  fontSize: 15,
  fontWeight: "bold",
  flexShrink: 1,
});

const Body = styled.Text({
  color: "#cbd5e1",
  fontSize: 13,
  lineHeight: 19,
});
