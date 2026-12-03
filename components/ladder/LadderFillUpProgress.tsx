import React from "react";
import styled from "styled-components/native";
import {
  getLadderEntrantsNeededToStart,
  getLadderEntrantsToStart,
} from "@shared/helpers";
import type { Ladder } from "@shared/types";

interface LadderFillUpProgressProps {
  ladder: Partial<
    Pick<Ladder, "entryFee" | "startAtEntrants" | "participantCount">
  >;
  compact?: boolean;
  testID?: string;
}

/** How full a fill-up ladder is: a bar and "joined / target joined". */
const LadderFillUpProgress: React.FC<LadderFillUpProgressProps> = ({
  ladder,
  compact,
  testID,
}) => {
  const target = getLadderEntrantsToStart(ladder);
  const joined = Math.min(ladder.participantCount ?? 0, target);
  const remaining = getLadderEntrantsNeededToStart(
    ladder.participantCount ?? 0,
    ladder,
  );
  const height = compact ? 4 : 6;
  return (
    <>
      <Track style={{ height, borderRadius: height / 2 }}>
        <Fill
          style={{
            height,
            borderRadius: height / 2,
            width: `${(joined / target) * 100}%`,
          }}
        />
      </Track>
      {compact ? (
        <Label compact testID={testID}>
          {`${joined} / ${target} joined to start`}
        </Label>
      ) : (
        <Row>
          <Label testID={testID}>{`${joined} / ${target} joined`}</Label>
          <Remaining testID={testID ? `${testID}-remaining` : undefined}>
            {remaining > 0 ? `${remaining} to go` : "Starting soon"}
          </Remaining>
        </Row>
      )}
    </>
  );
};

const Track = styled.View({
  backgroundColor: "rgba(255, 255, 255, 0.12)",
  overflow: "hidden",
});

const Fill = styled.View({
  backgroundColor: "#00A2FF",
});

const Row = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
});

const Remaining = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
  fontWeight: "600",
  fontVariant: ["tabular-nums"],
});

const Label = styled.Text<{ compact?: boolean }>(
  ({ compact }: { compact?: boolean }) => ({
    color: compact ? "#c9d6e3" : "#ffffff",
    fontSize: compact ? 11 : 13,
    fontWeight: "600",
    marginTop: compact ? 4 : 0,
    fontVariant: ["tabular-nums"],
  }),
);

export default LadderFillUpProgress;
