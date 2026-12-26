import React from "react";
import { Dimensions } from "react-native";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";

import { LADDER_MATCH_STATUS } from "@shared";
import type { LadderMatch } from "@shared/types";

import { formatMatchDateShort } from "../../helpers/ladderMatchTime";
import {
  getLadderMatchProgress,
  getLadderMatchOutcome,
} from "../../helpers/ladderMatchProgress";
import {
  deriveLadderMatchStatus,
  type LadderMatchPhase,
} from "../../helpers/ladderMatchStatus";
import { formatCurrency } from "../../helpers/formatCurrency";
import { formatCourtLocation } from "../../helpers/locationCheckIn";
import MatchBonusPills, { PILL } from "./MatchBonusPills";
import { MatchCpTotal } from "./CpBreakdown";
import { getUserLadderMatchCp } from "../../helpers/ladderMatchCp";
import type { LadderMatchBonuses } from "@shared/helpers";
import { RatingBadge } from "../Rating/RatingCard";
import type { PosterRating } from "../../hooks/useMatchmakingRatings";

const { width: screenWidth } = Dimensions.get("window");
const isSmallScreen = screenWidth < 400;

export const MATCH_CARD_TITLE_FONT_SIZE = isSmallScreen ? 14 : 15;
export const MATCH_HEADER_TITLE_FONT_SIZE = isSmallScreen ? 20 : 22;
const SIDE_COLUMN_WIDTH = 110;

interface CheckinControl {
  checkedIn: boolean;
  onPress: () => void;
}

interface MatchCardProps {
  match: LadderMatch;
  onPress?: (match: LadderMatch) => void;
  showProgress?: boolean;
  checkin?: CheckinControl;
  flat?: boolean;
  onLocationPress?: () => void;
  forfeitLabel?: string;
  currentUserId?: string;
  showBestOf?: boolean;
  bonuses?: LadderMatchBonuses | null;
  showCourtFee?: boolean;
  posterRating?: PosterRating;
  testID?: string;
}

const feeLabel = (match: LadderMatch): string =>
  match.courtFee > 0
    ? `Court Fee - ${formatCurrency(match.courtFee, match.currencyType)}`
    : "No court fee";

const MatchCard: React.FC<MatchCardProps> = ({
  match,
  onPress,
  showProgress = false,
  checkin,
  flat = false,
  onLocationPress,
  forfeitLabel,
  currentUserId,
  showBestOf = true,
  bonuses,
  showCourtFee = true,
  posterRating,
  testID,
}) => {
  const place = flat
    ? formatCourtLocation(match.court)
    : match.court?.location?.city;
  const courtName = match.court?.courtName ?? "";
  const progress = getLadderMatchProgress(match);
  const hasCourtFee = match.courtFee > 0;
  const isCompleted = match.matchStatus === LADDER_MATCH_STATUS.COMPLETED;
  const isCancelled = match.matchStatus === LADDER_MATCH_STATUS.CANCELLED;
  const isExpired = match.matchStatus === LADDER_MATCH_STATUS.EXPIRED;
  // Only a terminal match reads as done: dim once completed, cancelled or
  // expired. A match that is merely past its scheduled time stays full contrast
  // (it may still be played/reported late, and inactivity expires it anyway).
  // The flat header variant always keeps full contrast.
  const dimmed = !flat && (isCompleted || isCancelled || isExpired);

  const status = deriveLadderMatchStatus(match, {
    selfCheckedIn: !!checkin?.checkedIn,
    pendingApproval: progress.pendingApproval,
    forfeitLabel,
    currentUserId,
  });
  const showStatus = showProgress || !!checkin;
  const outcome =
    currentUserId && isCompleted
      ? getLadderMatchOutcome(match, currentUserId)
      : "undecided";
  const tag = (testID ? `${testID}-` : "") + status.phase;
  const spec = showStatus ? PHASE_TAGS[status.phase] : undefined;
  let tagStatus: React.ReactNode = null;
  if (spec) {
    const { Tag, Text, icon } = spec;
    tagStatus = (
      <Tag testID={tag}>
        {icon && (
          <Ionicons name={icon.name} size={icon.size} color={icon.color} />
        )}
        <Text numberOfLines={1}>{status.label}</Text>
      </Tag>
    );
  } else if (showStatus && checkin) {
    tagStatus = (
      <CheckinButton
        activeOpacity={0.85}
        onPress={checkin.onPress}
        testID={testID ? `${testID}-checkin-button` : undefined}
      >
        <CheckinButtonText>{status.label}</CheckinButtonText>
      </CheckinButton>
    );
  }

  const titleBlock = (
    <TitleRow>
      <Title numberOfLines={flat ? undefined : 1} flat={flat}>
        {courtName}{" "}
        {!!onLocationPress && (
          <LocationLink
            testID={testID ? `${testID}-map-link` : undefined}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={onLocationPress}
          >
            <Ionicons name="open-outline" size={16} color="#00A2FF" />
          </LocationLink>
        )}
      </Title>
    </TitleRow>
  );
  const placeBlock = !!place && (
    <Subtitle
      numberOfLines={flat ? undefined : 1}
      testID={testID ? `${testID}-address` : undefined}
    >
      {place}
    </Subtitle>
  );
  const whenBlock = (
    <StatCell>
      <StatDate numberOfLines={1}>
        {formatMatchDateShort(match.matchDate)}
      </StatDate>
      <StatTime numberOfLines={1}>{match.matchTime?.start?.trim()}</StatTime>
    </StatCell>
  );
  const tagGroup = (
    <TagGroup>
      <Tag>
        <TagText>🏸 {match.shuttleType}</TagText>
      </Tag>
      {showBestOf ? (
        <Tag>
          <Ionicons name="trophy-outline" size={13} color="#9fb8c8" />
          <TagText>Best of {match.bestOf}</TagText>
        </Tag>
      ) : null}
    </TagGroup>
  );
  const showResultRow = isCompleted && outcome !== "undecided";
  const matchCp = showResultRow
    ? getUserLadderMatchCp(match, currentUserId, outcome === "win")
    : null;
  let sideBlock: React.ReactNode = null;
  if (tagStatus) {
    sideBlock = (
      <TagStatus>
        {tagStatus}
        {outcome !== "undecided" && !showResultRow && (
          <ResultBadgeText
            isWin={outcome === "win"}
            testID={testID ? `${testID}-result` : undefined}
          >
            {outcome === "win" ? "W" : "L"}
          </ResultBadgeText>
        )}
      </TagStatus>
    );
  } else if (showCourtFee && !showStatus && !match.playoffTieId) {
    sideBlock = (
      <FeeTag
        hasCourtFee={hasCourtFee}
        testID={testID ? `${testID}-fee` : undefined}
      >
        <FeeText hasCourtFee={hasCourtFee}>{feeLabel(match)}</FeeText>
      </FeeTag>
    );
  }
  const bonusPills =
    !flat && bonuses ? (
      <MatchBonusPills
        bonuses={bonuses}
        testID={testID ? `${testID}-bonus` : undefined}
      />
    ) : null;
  const bountyOnly =
    flat && outcome === "win" && bonuses && bonuses.bountyXp > 0
      ? { ...bonuses, distanceMultiplier: 0 }
      : null;
  const resultRow = showResultRow ? (
    <ResultRow flat={flat}>
      {flat ? (
        bountyOnly ? (
          <MatchBonusPills
            bonuses={bountyOnly}
            testID={testID ? `${testID}-bonus` : undefined}
          />
        ) : (
          <ResultLabel>{matchCp !== null ? "Match CP" : "Result"}</ResultLabel>
        )
      ) : (
        tagStatus
      )}
      <ResultRight>
        {matchCp !== null && (
          <MatchCpTotal
            cp={matchCp}
            testID={testID ? `${testID}-cp` : undefined}
          />
        )}
        <ResultBadgeText isWin={outcome === "win"}>
          {outcome === "win" ? "W" : "L"}
        </ResultBadgeText>
      </ResultRight>
    </ResultRow>
  ) : null;

  return (
    <Card
      testID={testID}
      activeOpacity={dimmed ? 0.55 : 0.8}
      isFlat={flat}
      disabled={!onPress}
      onPress={() => onPress?.(match)}
      style={dimmed ? { opacity: 0.55 } : undefined}
    >
      {flat ? (
        <>
          <HeaderRow flat>
            <Info>
              {titleBlock}
              {placeBlock}
            </Info>
            {whenBlock}
          </HeaderRow>
          <TagRow flat>
            {tagGroup}
            {sideBlock}
          </TagRow>
          {resultRow}
        </>
      ) : (
        <>
          <HeaderRow>
            <Info>
              {titleBlock}
              {placeBlock}
              {bonusPills && <PillRow>{tagGroup}</PillRow>}
            </Info>
            <WhenColumn>{whenBlock}</WhenColumn>
          </HeaderRow>
          <TagRow>
            <BottomPills>{bonusPills ?? tagGroup}</BottomPills>
            {sideBlock && !resultRow && <SideBottom>{sideBlock}</SideBottom>}
          </TagRow>
          {resultRow}
          {posterRating ? (
            <PosterRatingRow testID={testID ? `${testID}-rating` : undefined}>
              <PosterRatingLabel>{posterRating.label}</PosterRatingLabel>
              <RatingBadge
                rating={posterRating.rating}
                emptyLabel="New"
                testID={testID ? `${testID}-rating-overall` : undefined}
              />
            </PosterRatingRow>
          ) : null}
        </>
      )}
    </Card>
  );
};

export default MatchCard;

const PosterRatingRow = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: 12,
  paddingTop: 10,
  borderTopWidth: 1,
  borderColor: "rgb(26, 28, 54)",
});

const PosterRatingLabel = styled.Text({ color: "#aaa", fontSize: 12 });

const Card = styled.TouchableOpacity<{ isFlat: boolean }>(
  ({ isFlat }: { isFlat: boolean }) => ({
    flexDirection: "column",
    padding: isFlat ? 0 : isSmallScreen ? 13 : 15,
    borderRadius: isFlat ? 0 : 8,
    backgroundColor: isFlat ? "transparent" : "rgba(0, 0, 0, 0.3)",
    borderWidth: isFlat ? 0 : 1,
    borderColor: "rgb(26, 28, 54)",
  }),
);

const HeaderRow = styled.View<{ flat?: boolean }>(
  ({ flat }: { flat?: boolean }) => ({
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: flat ? "flex-start" : "center",
    gap: flat ? 12 : 10,
  }),
);

const Info = styled.View({
  flex: 1,
  minWidth: 0,
});

const TitleRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
});

const Title = styled.Text<{ flat?: boolean }>(
  ({ flat }: { flat?: boolean }) => ({
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: flat ? MATCH_HEADER_TITLE_FONT_SIZE : MATCH_CARD_TITLE_FONT_SIZE,
    flexShrink: 1,
  }),
);

const LocationLink = styled.TouchableOpacity({
  padding: 2,
});

const Subtitle = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
  marginTop: 3,
});

const TagRow = styled.View<{ flat?: boolean }>(
  ({ flat }: { flat?: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: flat ? 8 : 10,
    marginTop: flat ? 32 : 10,
  }),
);

const WhenColumn = styled.View({
  width: SIDE_COLUMN_WIDTH,
  alignItems: "center",
  justifyContent: "center",
});

const PillRow = styled.View({
  marginTop: 10,
});

const BottomPills = styled.View({
  flex: 1,
  minWidth: 0,
});

const SideBottom = styled.View({
  minWidth: SIDE_COLUMN_WIDTH,
  alignItems: "center",
});

const ResultRow = styled.View<{ flat?: boolean }>(
  ({ flat }: { flat?: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: flat ? 14 : 10,
    paddingTop: flat ? 12 : 10,
    borderTopWidth: 1,
    borderTopColor: "#15263a",
  }),
);

const ResultLabel = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
});

const ResultRight = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
});

const TagGroup = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  flexShrink: 1,
});

const TagStatus = styled.View({
  flexShrink: 0,
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
});

const ResultBadgeText = styled.Text<{ isWin: boolean }>(
  ({ isWin }: { isWin: boolean }) => ({
    color: isWin ? "#19a800" : "#FF4B6E",
    fontSize: 15,
    fontWeight: "800",
  }),
);

const Tag = styled.View({
  ...PILL,
  backgroundColor: "#152534",
});

const TagText = styled.Text({
  color: "#cbd5e1",
  fontSize: 11,
  fontWeight: "500",
});

const AwaitingTag = styled.View({
  ...PILL,
});

const AwaitingTagText = styled.Text({
  color: "#FFA500",
  fontSize: 11,
  fontWeight: "600",
});

const CheckedInTag = styled.View({
  ...PILL,
  backgroundColor: "rgba(0, 200, 83, 0.15)",
});

const CheckedInTagText = styled.Text({
  color: "#5ef0a6",
  fontSize: 11,
  fontWeight: "600",
});

const CompletedTag = styled(CheckedInTag)({});
const CompletedTagText = styled(CheckedInTagText)({});

const StartedTag = styled.View({
  ...PILL,
  backgroundColor: "rgba(0, 162, 255, 0.16)",
});

const StartedTagText = styled.Text({
  color: "#4db8ff",
  fontSize: 11,
  fontWeight: "600",
});

const WaitingTag = styled.View({
  ...PILL,
  backgroundColor: "rgba(255, 255, 255, 0.06)",
});

const WaitingTagText = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
  fontWeight: "600",
});

const CancelledTag = styled.View({
  ...PILL,
  backgroundColor: "rgba(255, 255, 255, 0.06)",
});

const CancelledTagText = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
  fontWeight: "600",
});

const ForfeitTag = styled.View({
  ...PILL,
  backgroundColor: "rgba(255, 165, 0, 0.12)",
});

const ForfeitTagText = styled.Text({
  color: "#FFA500",
  fontSize: 11,
  fontWeight: "600",
});

const StatCell = styled.View({
  alignItems: "center",
  justifyContent: "center",
  minWidth: 72,
  maxWidth: 100,
});

const CheckinButton = styled.TouchableOpacity({
  paddingHorizontal: 12,
  paddingVertical: 7,
  borderRadius: 8,
  backgroundColor: "#00A2FF",
});

const CheckinButtonText = styled.Text({
  color: "#ffffff",
  fontSize: 12,
  fontWeight: "700",
  textAlign: "center",
});

const StatDate = styled.Text({
  color: "#aab7c4",
  fontSize: 12,
});

const StatTime = styled.Text({
  color: "#ffffff",
  fontSize: 22,
  fontWeight: "bold",
  marginTop: 2,
});

const FeeTag = styled.View<{ hasCourtFee: boolean }>(
  ({ hasCourtFee }: { hasCourtFee: boolean }) => ({
    ...PILL,
    justifyContent: "center",
    backgroundColor: hasCourtFee ? "#003362ff" : "#1b4600ff",
  }),
);

const FeeText = styled.Text<{ hasCourtFee: boolean }>(
  ({ hasCourtFee }: { hasCourtFee: boolean }) => ({
    color: hasCourtFee ? "#4dbeffff" : "#00FF00",
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  }),
);

interface PhaseTagSpec {
  Tag: React.ComponentType<{ testID?: string; children?: React.ReactNode }>;
  Text: React.ComponentType<{
    numberOfLines?: number;
    children?: React.ReactNode;
  }>;
  icon?: {
    name: React.ComponentProps<typeof Ionicons>["name"];
    size: number;
    color: string;
  };
}

const PHASE_TAGS: Partial<Record<LadderMatchPhase, PhaseTagSpec>> = {
  forfeit: {
    Tag: ForfeitTag,
    Text: ForfeitTagText,
    icon: { name: "flag", size: 13, color: "#FFA500" },
  },
  "no-show-review": {
    Tag: ForfeitTag,
    Text: ForfeitTagText,
    icon: { name: "flag-outline", size: 13, color: "#FFA500" },
  },
  cancelled: {
    Tag: CancelledTag,
    Text: CancelledTagText,
    icon: { name: "close-circle-outline", size: 16, color: "#9fb8c8" },
  },
  expired: {
    Tag: CancelledTag,
    Text: CancelledTagText,
    icon: { name: "hourglass-outline", size: 15, color: "#9fb8c8" },
  },
  completed: {
    Tag: CompletedTag,
    Text: CompletedTagText,
    icon: { name: "checkmark-circle-outline", size: 16, color: "#5ef0a6" },
  },
  "checked-in": {
    Tag: CheckedInTag,
    Text: CheckedInTagText,
    icon: { name: "checkmark-circle-outline", size: 16, color: "#5ef0a6" },
  },
  started: { Tag: StartedTag, Text: StartedTagText },
  "awaiting-approval": { Tag: AwaitingTag, Text: AwaitingTagText },
  "awaiting-confirmation": { Tag: AwaitingTag, Text: AwaitingTagText },
  "waiting-players": { Tag: WaitingTag, Text: WaitingTagText },
};
