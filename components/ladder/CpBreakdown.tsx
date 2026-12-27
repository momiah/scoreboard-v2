import React from "react";
import type { ImageSourcePropType } from "react-native";
import styled from "styled-components/native";
import {
  DECISIVE_WIN_MARGIN,
  formatLadderCpShare,
  getLadderGameCpLines,
} from "@shared/helpers";
import type { LadderGameCpLine } from "@shared/helpers";
import type { LadderGameCp } from "@shared/types";

import { medalIcons } from "../../rankingMedals";
import { formatSignedCp } from "../../helpers/ladderMatchCp";

const streakIcon = (run: number): ImageSourcePropType | undefined => {
  if (run >= 7) return medalIcons.win_streak_7;
  if (run >= 5) return medalIcons.win_streak_5;
  if (run >= 3) return medalIcons.win_streak_3;
  return undefined;
};

interface LineView {
  label: string;
  detail?: string;
  icon?: ImageSourcePropType;
}

const describeLine = (line: LadderGameCpLine, won: boolean): LineView => {
  switch (line.key) {
    case "win":
      return { label: "Win" };
    case "loss":
      return { label: "Loss" };
    case "streak":
      return {
        label: won ? "Win streak" : "Losing streak",
        detail: `${line.streak} in a row · ×${line.multiplier}`,
        icon: won ? streakIcon(line.streak ?? 0) : undefined,
      };
    case "upset":
      return {
        label: won ? "Upset" : "Rank gap",
        detail: `×${line.multiplier}`,
      };
    case "assassin":
      return {
        label: "Assassin",
        detail: `${won ? "won" : "lost"} by ${DECISIVE_WIN_MARGIN}+ · ×${line.multiplier}`,
        icon: medalIcons.demon_win,
      };
    case "longDistance":
      return {
        label: "Ranger",
        detail: `×${line.multiplier}`,
        icon: medalIcons.long_distance,
      };
    case "familiarity":
      return {
        label: "Familiarity",
        detail: `played often · ${formatLadderCpShare(line.share ?? 1)} of the CP`,
      };
  }
};

export const MatchCpTotal: React.FC<{ cp: number; testID?: string }> = ({
  cp,
  testID,
}) => (
  <TotalText negative={cp < 0} testID={testID}>
    {formatSignedCp(cp)} CP
  </TotalText>
);

export const GameCpStrip: React.FC<{
  cp: LadderGameCp | null;
  testID?: string;
}> = ({ cp, testID }) => {
  if (!cp) return null;
  return (
    <Strip>
      <StripLabel>CP earned</StripLabel>
      <StripValue negative={cp.finalXp < 0} testID={testID}>
        {formatSignedCp(cp.finalXp)} CP
      </StripValue>
    </Strip>
  );
};

export const GameCpBreakdown: React.FC<{ cp: LadderGameCp }> = ({ cp }) => {
  const won = cp.baseXp > 0;
  const lines = getLadderGameCpLines(cp);
  return (
    <BreakdownCard testID="game-cp-breakdown">
      {lines.map((line, index) => {
        const view = describeLine(line, won);
        return (
          <Row key={line.key} testID={`game-cp-line-${line.key}`}>
            <RowLeft>
              {view.icon ? <SmallIcon source={view.icon} /> : null}
              <RowLabel>{view.label}</RowLabel>
              {view.detail ? <RowDetail>{view.detail}</RowDetail> : null}
            </RowLeft>
            <RowValue bonus={index > 0} negative={line.value < 0}>
              {index > 0 || line.value < 0
                ? formatSignedCp(line.value)
                : line.value}
            </RowValue>
          </Row>
        );
      })}
      <Row last>
        <TotalLabel>Total</TotalLabel>
        <SummaryTotal
          negative={cp.finalXp < 0}
          testID="game-cp-breakdown-total"
        >
          {formatSignedCp(cp.finalXp)} CP
        </SummaryTotal>
      </Row>
      <Note>
        Bounty CP is a match bonus, so it shows on the match card, not here.
      </Note>
    </BreakdownCard>
  );
};

type Signed = { negative?: boolean };

const TotalText = styled.Text<Signed>(({ negative }: Signed) => ({
  color: negative ? "#ff6b6b" : "#FFC800",
  fontSize: 15,
  fontWeight: "800",
}));

const Strip = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  marginTop: 4,
  paddingHorizontal: 16,
  paddingVertical: 10,
  borderTopWidth: 1,
  borderTopColor: "rgba(255, 255, 255, 0.06)",
});

const StripLabel = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
});

const StripValue = styled.Text<Signed>(({ negative }: Signed) => ({
  color: negative ? "#ff6b6b" : "#FFC800",
  fontSize: 13,
  fontWeight: "700",
}));

const SmallIcon = styled.Image({
  width: 16,
  height: 16,
});

const BreakdownCard = styled.View({
  marginHorizontal: 16,
  marginTop: 6,
  marginBottom: 16,
  paddingHorizontal: 14,
  paddingTop: 12,
  borderRadius: 10,
  backgroundColor: "#001123",
  borderWidth: 1,
  borderColor: "rgb(9, 33, 62)",
});

const SummaryTotal = styled.Text<Signed>(({ negative }: Signed) => ({
  color: negative ? "#ff6b6b" : "#FFC800",
  fontSize: 20,
  fontWeight: "800",
}));

const Row = styled.View<{ last?: boolean }>(({ last }: { last?: boolean }) => ({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingVertical: 10,
  borderBottomWidth: last ? 0 : 1,
  borderBottomColor: "#15263a",
  gap: 10,
}));

const RowLeft = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 7,
  flexShrink: 1,
});

const RowLabel = styled.Text({
  color: "#ffffff",
  fontSize: 13,
  flexShrink: 1,
});

const RowDetail = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
  flexShrink: 1,
});

const RowValue = styled.Text<Signed & { bonus?: boolean }>(
  ({ negative, bonus }: Signed & { bonus?: boolean }) => ({
    color: negative ? "#ff6b6b" : bonus ? "#4db8ff" : "#ffffff",
    fontSize: 13,
    fontWeight: bonus ? "700" : "600",
  }),
);

const TotalLabel = styled.Text({
  color: "#ffffff",
  fontSize: 14,
  fontWeight: "700",
});

const Note = styled.Text({
  color: "#9fb8c8",
  fontSize: 11,
  lineHeight: 16,
  paddingBottom: 12,
});
