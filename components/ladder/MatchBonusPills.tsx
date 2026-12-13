import React from "react";
import styled from "styled-components/native";
import type { LadderMatchBonuses } from "@shared/helpers";

import { medalIcons } from "../../rankingMedals";

export const PILL = {
  flexDirection: "row",
  alignItems: "center",
  gap: 4,
  height: 22,
  paddingHorizontal: 7,
  borderRadius: 7,
} as const;

const formatMultiplier = (multiplier: number) =>
  `×${Number.isInteger(multiplier) ? multiplier : multiplier.toFixed(1)}`;

interface MatchBonusPillsProps {
  bonuses: LadderMatchBonuses;
  testID?: string;
}

const MatchBonusPills: React.FC<MatchBonusPillsProps> = ({
  bonuses,
  testID,
}) => (
  <Row testID={testID}>
    {bonuses.distanceMultiplier > 0 && (
      <DistancePill testID={testID ? `${testID}-distance` : undefined}>
        <Icon source={medalIcons.long_distance} />
        <DistanceValue>
          {formatMultiplier(bonuses.distanceMultiplier)} CP
        </DistanceValue>
        {bonuses.distanceMiles !== null && (
          <Miles>{Math.round(bonuses.distanceMiles)} mi</Miles>
        )}
      </DistancePill>
    )}
    {bonuses.bountyXp > 0 && (
      <BountyPill testID={testID ? `${testID}-bounty` : undefined}>
        <Icon source={medalIcons.bounty} />
        <BountyValue>+{bonuses.bountyXp} CP</BountyValue>
      </BountyPill>
    )}
  </Row>
);

export default MatchBonusPills;

const Row = styled.View({
  flexDirection: "row",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 5,
});

const DistancePill = styled.View({
  ...PILL,
  backgroundColor: "rgba(0, 162, 255, 0.14)",
});

const BountyPill = styled.View({
  ...PILL,
  backgroundColor: "rgba(255, 200, 0, 0.12)",
});

const Icon = styled.Image({
  width: 16,
  height: 16,
});

const DistanceValue = styled.Text({
  color: "#4db8ff",
  fontSize: 11,
  fontWeight: "600",
});

const Miles = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
});

const BountyValue = styled.Text({
  color: "#FFC800",
  fontSize: 11,
  fontWeight: "600",
});
