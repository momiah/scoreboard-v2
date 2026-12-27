import React, { useContext, useEffect, useMemo, useState } from "react";
import styled from "styled-components/native";
import {
  LADDER_FAMILIARITY_FULL_CP_MEETINGS,
  formatLadderCpShare,
  getLadderFamiliarityCpShare,
} from "@shared/helpers";

import { UserContext } from "../../context/UserContext";

interface LadderFamiliarityProps {
  /** The side's opponentMeetings: userId (singles) or teamKey (doubles) → matches played. */
  meetings?: Record<string, number> | null;
  /** "player" or "team", for the copy. */
  noun: "player" | "team";
  /** Ladder teams by teamKey, so doubles opponents show their team name. */
  teamNames?: Record<string, string>;
  testID?: string;
}

const shareColor = (share: number) =>
  share >= 1 ? "#22c55e" : share >= 0.5 ? "#FAB234" : "#FF4B6E";

/**
 * How often a ladder side has played each opponent this season, and the share
 * of the CP its next match against them earns (the familiarity score).
 */
const LadderFamiliarity: React.FC<LadderFamiliarityProps> = ({
  meetings,
  noun,
  teamNames,
  testID = "ladder-familiarity",
}) => {
  const { getUserById } = useContext(UserContext);
  const opponents = useMemo(
    () =>
      Object.entries(meetings ?? {})
        .filter(([, count]) => count > 0)
        .sort(([keyA, a], [keyB, b]) => b - a || keyA.localeCompare(keyB)),
    [meetings],
  );
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const memberIds = (key: string) =>
      noun === "team" ? key.split("-") : [key];
    const userIds = [
      ...new Set(opponents.flatMap(([key]) => memberIds(key))),
    ];
    Promise.all(
      userIds.map(async (userId) => {
        const user = await getUserById(userId);
        return [userId, user?.username ?? ""] as const;
      }),
    )
      .then((entries) => {
        if (!active) return;
        const usernames = Object.fromEntries(entries);
        setNames(
          Object.fromEntries(
            opponents.map(([key]) => [
              key,
              teamNames?.[key]?.trim() ||
                memberIds(key)
                  .map((userId) => usernames[userId])
                  .filter(Boolean)
                  .join(" & "),
            ]),
          ),
        );
      })
      .catch((error) => console.error("Error loading familiarity names:", error));
    return () => {
      active = false;
    };
  }, [opponents, noun, teamNames, getUserById]);

  return (
    <Section testID={testID}>
      <Title>Familiarity</Title>
      <Explainer>
        {`The first ${LADDER_FAMILIARITY_FULL_CP_MEETINGS} matches against each ${noun} this season earn full CP. Each one after that earns less.`}
      </Explainer>
      {opponents.length === 0 ? (
        <Empty testID={`${testID}-empty`}>No matches played yet this season.</Empty>
      ) : (
        opponents.map(([key, count]) => {
          const share = getLadderFamiliarityCpShare(count + 1);
          return (
            <Row key={key} testID={`${testID}-${key}`}>
              <Name numberOfLines={1}>{names[key] || " "}</Name>
              <Played testID={`${testID}-${key}-played`}>
                {`${count} played`}
              </Played>
              <Share
                color={shareColor(share)}
                testID={`${testID}-${key}-next`}
              >
                {`Next ${formatLadderCpShare(share)} CP`}
              </Share>
            </Row>
          );
        })
      )}
    </Section>
  );
};

export default LadderFamiliarity;

const Section = styled.View({
  marginTop: 24,
  padding: 15,
  borderRadius: 12,
  backgroundColor: "rgba(255, 255, 255, 0.04)",
});

const Title = styled.Text({
  color: "white",
  fontSize: 16,
  fontWeight: "bold",
  marginBottom: 6,
});

const Explainer = styled.Text({
  color: "#aaa",
  fontSize: 12,
  marginBottom: 10,
});

const Empty = styled.Text({
  color: "#aaa",
  fontSize: 13,
});

const Row = styled.View({
  flexDirection: "row",
  alignItems: "center",
  paddingVertical: 8,
  borderTopWidth: 1,
  borderTopColor: "#262626",
});

const Name = styled.Text({
  flex: 1,
  color: "white",
  fontSize: 14,
});

const Played = styled.Text({
  color: "#aaa",
  fontSize: 13,
  marginHorizontal: 10,
});

type ShareColor = { color: string };

const Share = styled.Text<ShareColor>(({ color }: ShareColor) => ({
  color,
  fontSize: 13,
  fontWeight: "bold",
}));
