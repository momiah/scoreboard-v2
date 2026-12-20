import React, { useContext } from "react";
import styled from "styled-components/native";

import { GameContext } from "../../../context/GameContext";
import MedalDisplay from "../MedalDisplay";
import { formatDisplayName } from "../../../helpers/formatDisplayName";
import { RatingScore } from "../../Rating/RatingCard";

const getOrdinalSuffix = (num) => {
  const j = num % 10;
  const k = num % 100;
  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
};

const teamLabel = (team) =>
  team.teamName?.trim() || (team.team ?? []).join(" & ");

/**
 * Ladder/competition standings row, rendered for either a player or a team.
 * A team shows its name and no rank medal (teams only earn per-ladder CP).
 * Ladder standings pass `rating` (the overall, or null while unrated) to show
 * a Rating column in place of the rank medal.
 * @param {{ player?: any, team?: any, rank: number, onPress?: any, ladder?: any, rating?: number | null }} props
 */
const PerformanceRow = ({
  player,
  team,
  rank,
  onPress = null,
  ladder = null,
  rating = undefined,
}) => {
  const { findRankIndex, recentGameResult, recentMatchResult } =
    useContext(GameContext);

  const isTeam = !!team;
  const entity = team || player;
  const isLadder = !!ladder;
  const pointDifference = entity.totalPointDifference || 0;
  const displayName = isTeam
    ? teamLabel(team)
    : formatDisplayName(player) || player.username || "";
  const playerXp = player?.XP || 0;
  const rankLevel = findRankIndex(playerXp) + 1;

  return (
    <TableRow
      testID={`performance-row-${entity.userId ?? entity.teamKey}`}
      activeOpacity={onPress ? 0.7 : 1}
      disabled={!onPress}
      onPress={onPress ? () => onPress(entity) : undefined}
    >
      <TableCell>
        <Rank testID={`performance-rank-${entity.userId ?? entity.teamKey}`}>{rank > 0 ? `${rank}${getOrdinalSuffix(rank)}` : "-"}</Rank>
      </TableCell>

      <PlayerNameCell>
        <PlayerName numberOfLines={1}>{displayName}</PlayerName>
        {isLadder
          ? recentMatchResult(entity.matchResultLog ?? [])
          : recentGameResult(entity.resultLog ?? [])}
      </PlayerNameCell>

      <TableCell>
        <StatTitle>Wins</StatTitle>
        <Stat testID={`ladder-performance-wins-${entity.userId ?? entity.teamKey}`}>
          {entity.numberOfWins ?? 0}
        </Stat>
      </TableCell>

      <TableCell>
        <StatTitle>PD</StatTitle>
        <Stat
          testID={`ladder-performance-pd-${entity.userId ?? entity.teamKey}`}
          style={{ color: pointDifference < 0 ? "red" : "green" }}
        >
          {pointDifference}
        </Stat>
      </TableCell>

      {isLadder && (
        <TableCell>
          <StatTitle>CP</StatTitle>
          <Stat testID={`ladder-performance-cp-${entity.userId ?? entity.teamKey}`}>
            {(isTeam ? entity.XP : entity.competitionXP) ?? 0}
          </Stat>
        </TableCell>
      )}

      {rating !== undefined && (
        <TableCell style={{ paddingRight: 12 }}>
          <StatTitle>Rating</StatTitle>
          <RatingScore
            score={rating}
            testID={`ladder-performance-rating-${entity.userId ?? entity.teamKey}`}
          />
        </TableCell>
      )}

      {!isTeam && rating === undefined && (
        <TableCell>
          <MedalDisplay xp={playerXp.toFixed(0)} size={45} />
          <Stat style={{ fontSize: 12 }}>{rankLevel}</Stat>
        </TableCell>
      )}
    </TableRow>
  );
};

export default PerformanceRow;

const TableRow = styled.TouchableOpacity({
  flexDirection: "row",
});

const TableCell = styled.View({
  flex: 1,
  justifyContent: "center",
  alignItems: "center",
  paddingTop: 15,
  paddingBottom: 15,
  borderTopWidth: 1,
  borderColor: "rgb(9, 33, 62)",
});

const PlayerNameCell = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingTop: 15,
  paddingBottom: 15,
  paddingRight: 5,
  width: 130,
  borderTopWidth: 1,
  borderColor: "rgb(9, 33, 62)",
});

const PlayerName = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "white",
  flexShrink: 1,
});

const Rank = styled.Text({
  fontSize: 14,
  color: "#00A2FF",
  fontWeight: "bold",
});

const StatTitle = styled.Text({
  fontSize: 12,
  color: "#aaa",
});

const Stat = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "white",
});
