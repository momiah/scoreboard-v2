import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  ScrollView,
  LayoutAnimation,
  Platform,
  UIManager,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NavigationProp, ParamListBase } from "@react-navigation/native";
import styled from "styled-components/native";
import moment from "moment";
import { Ionicons } from "@expo/vector-icons";

import {
  hasUserCheckedIn,
  getReportableLadderGameId,
  getSportsmanshipRatingClosesAt,
  LADDER_MATCH_STATUS,
  LADDER_TYPE,
  COMPETITION_TYPES,
} from "@shared";
import type {
  LadderMatch,
  Game,
  GameTeam,
  Player,
  ScoreboardProfile,
  TeamStats,
} from "@shared/types";

import { UserContext } from "../../context/UserContext";
import { LadderContext } from "../../context/LadderContext";
import { GameContext } from "../../context/GameContext";
import { PopupContext } from "../../context/PopupContext";
import MedalDisplay from "../performance/MedalDisplay";
import { FixtureGameItem } from "../Tournaments/Fixtures/FixturesAtoms";
import { GameCpStrip } from "./CpBreakdown";
import { getUserGameCp } from "../../helpers/ladderMatchCp";
import { useFixturesScrollToGame } from "../Tournaments/Fixtures/useFixturesScrollToGame";
import AddTournamentGameModal from "../Modals/AddTournamentGameModal";
import InfoModal from "../Modals/InfoModal";
import type { LadderSeasonClose } from "../../hooks/useLadderSeasonClose";
import { formatDisplayName } from "../../helpers/formatDisplayName";
import { getLadderMatchScore } from "../../helpers/ladderMatchProgress";
import MatchScoreBar from "./MatchScoreBar";
import { ccDefaultImage } from "../../mockImages/index";
import { fetchUserSportsmanshipRating } from "../../services/sportsmanshipRatings";

interface ParticipantProfile {
  userId: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  profileImage?: string;
  profileDetail?: { XP?: number };
}

interface GameLobbyProps {
  ladderId: string;
  ladderName?: string;
  match: LadderMatch;
  currentUserId?: string;
  checkedIn: boolean;
  /** Scroll to and glow this game on mount (e.g. from a dispute link). */
  highlightGameId?: string;
  /** Glow colour for the highlighted game; defaults to the ladder blue. */
  highlightColor?: string;
  seasonClose?: LadderSeasonClose;
}

type LobbyGameTeam = GameTeam & { teamName?: string };
type LobbyGame = Omit<Game, "team1" | "team2"> & {
  team1: LobbyGameTeam;
  team2: LobbyGameTeam;
};

const GameLobby: React.FC<GameLobbyProps> = ({
  ladderId,
  ladderName,
  match,
  currentUserId,
  checkedIn,
  highlightGameId,
  highlightColor = "#00A2FF",
  seasonClose,
}) => {
  const { getUserById, currentUser } = useContext(UserContext);
  const { fetchLadderTeams, fetchLadderParticipants } =
    useContext(LadderContext);
  const { findRankIndex } = useContext(GameContext);
  const { showBottomToast } = useContext(PopupContext);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();

  const [players, setPlayers] = useState<ParticipantProfile[]>([]);
  const [ladderTeamByKey, setLadderTeamByKey] = useState<
    Record<string, TeamStats>
  >({});
  const [participantByUserId, setParticipantByUserId] = useState<
    Record<string, ScoreboardProfile>
  >({});
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [resultsClosedVisible, setResultsClosedVisible] = useState(false);
  const [gameModalVisible, setGameModalVisible] = useState(false);
  const [checkinCollapsed, setCheckinCollapsed] = useState(
    match.matchStatus === LADDER_MATCH_STATUS.COMPLETED,
  );

  const isCompleted = match.matchStatus === LADDER_MATCH_STATUS.COMPLETED;
  const allCheckedIn = players.length > 0 && checkedIn;

  // The one shell that may be reported now: games run in order from game 1 and
  // lock once a side reaches the decider. null once the match is decided.
  const reportableGameId = getReportableLadderGameId(
    match.games ?? [],
    match.bestOf ?? match.games?.length ?? 0,
  );

  // Scroll to and glow a game when linked here (e.g. from a dispute).
  const { scrollRef, gameRefs, highlightedGameId, glowAnim } =
    useFixturesScrollToGame(highlightGameId);
  const gamesLocked = isCompleted || !allCheckedIn;

  const isParticipant =
    !!currentUserId && (match.participants ?? []).includes(currentUserId);
  const score = getLadderMatchScore(match, match.createdBy);
  const viewerOutcome = getLadderMatchScore(match, currentUserId ?? "").outcome;

  const isDoubles =
    match.ladderType === LADDER_TYPE.DOUBLES || match.participants.length > 2;

  const ratingClosesAt = isParticipant ? getSportsmanshipRatingClosesAt(match) : null;
  const canRate = !!ratingClosesAt;
  const [userHasRated, setUserHasRated] = useState<boolean | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!canRate || !currentUserId || !match.ladderMatchId) return;
      let active = true;
      fetchUserSportsmanshipRating({ ladderId, matchId: match.ladderMatchId, userId: currentUserId })
        .then((rating) => active && setUserHasRated(!!rating))
        .catch(() => active && setUserHasRated(null));
      return () => {
        active = false;
      };
    }, [ladderId, match.ladderMatchId, currentUserId, canRate]),
  );
  const ratingOpen = !!ratingClosesAt && Date.now() < ratingClosesAt.getTime();
  const ratingHoursLeft = ratingClosesAt
    ? Math.max(1, Math.ceil((ratingClosesAt.getTime() - Date.now()) / 3_600_000))
    : 0;
  const ratingHint =
    ratingHoursLeft < 24
      ? `Closes in ${ratingHoursLeft} hour${ratingHoursLeft === 1 ? "" : "s"}`
      : `Closes in ${Math.ceil(ratingHoursLeft / 24)} days`;
  const matchTeams = match.teams ?? [];
  const hasTwoTeams = isDoubles && matchTeams.length === 2;

  // enable LayoutAnimation on Android
  useEffect(() => {
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const toggleCheckin = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCheckinCollapsed((s) => !s);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const profiles = await Promise.all(
          match.participants.map((id) => getUserById(id)),
        );
        if (active) {
          setPlayers(profiles.filter((p): p is ParticipantProfile => !!p));
        }
      } catch (error) {
        console.error("Error loading match players:", error);
        if (active) setPlayers([]);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [match.participants, getUserById]);

  // Doubles: fetch the ladder's teams (by teamKey) so the score bar, shells and
  // team headers can show the team name/photo and link to the team page —
  // MatchTeam carries only ids.
  useEffect(() => {
    if (!isDoubles || matchTeams.length === 0) {
      setLadderTeamByKey({});
      return;
    }
    let active = true;
    (async () => {
      try {
        const teams = await fetchLadderTeams(ladderId);
        const map: Record<string, TeamStats> = {};
        teams.forEach((t) => {
          if (t.teamKey) map[t.teamKey] = t;
        });
        if (active) setLadderTeamByKey(map);
      } catch (error) {
        console.error("Error loading ladder teams:", error);
        if (active) setLadderTeamByKey({});
      }
    })();
    return () => {
      active = false;
    };
  }, [isDoubles, matchTeams.length, ladderId, fetchLadderTeams]);

  // Singles: fetch the ladder participant docs so a check-in row can open the
  // player's ladder profile (per-ladder stats), not their global profile.
  useEffect(() => {
    if (isDoubles) {
      setParticipantByUserId({});
      return;
    }
    let active = true;
    (async () => {
      try {
        const rows = await fetchLadderParticipants(ladderId);
        const map: Record<string, ScoreboardProfile> = {};
        rows.forEach((p) => {
          if (p.userId) map[p.userId] = p;
        });
        if (active) setParticipantByUserId(map);
      } catch (error) {
        console.error("Error loading ladder participants:", error);
        if (active) setParticipantByUserId({});
      }
    })();
    return () => {
      active = false;
    };
  }, [isDoubles, ladderId, fetchLadderParticipants]);

  const teamName = (t?: TeamStats): string =>
    t ? t.teamName?.trim() || (t.team ?? []).join(" & ") : "Team";

  const toPlayerCell = (p?: ParticipantProfile): Player | null =>
    p
      ? {
          userId: p.userId,
          firstName: p.firstName ?? "",
          lastName: p.lastName ?? "",
          username: p.username ?? "",
          displayName: formatDisplayName(p),
        }
      : null;

  const profileById = new Map(players.map((p) => [p.userId, p]));
  const teamKeyByPlayer = new Map<string, string>();
  matchTeams.forEach((t) =>
    t.playerIds.forEach((id) => teamKeyByPlayer.set(id, t.teamKey)),
  );
  const teamNameForCells = (team?: GameTeam): string => {
    const uid = team?.player1?.userId ?? team?.player2?.userId ?? undefined;
    const key = uid ? teamKeyByPlayer.get(uid) : undefined;
    return key ? teamName(ladderTeamByKey[key]) : "";
  };

  // The poster's side is always on the left, the accepter's on the right.
  const teamForKey = (key?: string): TeamStats | undefined =>
    key ? ladderTeamByKey[key] : undefined;
  const poster = players.find((p) => p.userId === match.createdBy);
  const accepters = players.filter((p) => p.userId !== match.createdBy);
  const leftNames = hasTwoTeams
    ? [teamName(teamForKey(matchTeams[0]?.teamKey))]
    : [poster ? formatDisplayName(poster) : "Player"];
  const rightNames = hasTwoTeams
    ? [teamName(teamForKey(matchTeams[1]?.teamKey))]
    : accepters.length > 0
      ? accepters.map((p) => formatDisplayName(p))
      : ["Opponent"];

  const gamesWithPlayers: LobbyGame[] = match.games.map((game) => {
    const filled = !!(game.team1?.player1 || game.team2?.player1);

    let team1: GameTeam = game.team1;
    let team2: GameTeam = game.team2;
    if (!filled) {
      if (hasTwoTeams) {
        const posterCells = (matchTeams[0]?.playerIds ?? []).map((id) =>
          toPlayerCell(profileById.get(id)),
        );
        const accepterCells = (matchTeams[1]?.playerIds ?? []).map((id) =>
          toPlayerCell(profileById.get(id)),
        );
        team1 = {
          ...game.team1,
          player1: posterCells[0] ?? null,
          player2: posterCells[1] ?? null,
        };
        team2 = {
          ...game.team2,
          player1: accepterCells[0] ?? null,
          player2: accepterCells[1] ?? null,
        };
      } else {
        team1 = { ...game.team1, player1: toPlayerCell(poster), player2: null };
        team2 = {
          ...game.team2,
          player1: toPlayerCell(accepters[0]),
          player2: isDoubles ? toPlayerCell(accepters[1]) : null,
        };
      }
    }

    return {
      ...game,
      team1: hasTwoTeams
        ? { ...team1, teamName: teamNameForCells(team1) }
        : team1,
      team2: hasTwoTeams
        ? { ...team2, teamName: teamNameForCells(team2) }
        : team2,
    };
  });

  const handleGamePress = (game: Game) => {
    if (!isParticipant && !game.result && !game.approvalStatus) return;
    if (!allCheckedIn && !isCompleted) {
      showBottomToast("All players must check in to start the games", "info");
      return;
    }

    // A reported game (score submitted) opens the shared GameScreen to
    // view/approve/watch, exactly like League/Tournament. An unreported shell
    // opens the report modal so a player can submit the score.
    const isReported = !!game.result || (game.approvalStatus ?? "") !== "";

    if (isReported) {
      navigation.navigate("GameScreen", {
        gameId: game.gameId,
        competitionId: ladderId,
        competitionType: COMPETITION_TYPES.LADDER,
        competitionName: ladderName ?? match.court?.courtName ?? "Ladder match",
        gamescore: game.gamescore ?? "",
        date: game.date ?? "",
        team1: game.team1,
        team2: game.team2,
        ladderId,
        matchId: match.ladderMatchId,
      });
      return;
    }

    if (isCompleted) return;

    // Only the next live shell is reportable; everything else is locked (an
    // earlier game still to report, or a dead rubber past the decider).
    if (game.gameId !== reportableGameId) {
      showBottomToast(
        reportableGameId
          ? "Report the current game before the next one"
          : "This match is already decided",
        "info",
      );
      return;
    }

    const resultsDeadline = seasonClose?.resultsDeadline;
    if (
      !match.playoffTieId &&
      resultsDeadline &&
      Date.now() >= resultsDeadline.getTime()
    ) {
      setResultsClosedVisible(true);
      return;
    }

    setSelectedGame(game);
    setGameModalVisible(true);
  };

  const shortDate = (date: Date | null | undefined) =>
    date ? moment(date).format("ddd D MMM") : "";

  // A check-in row opens a player's profile: doubles → global profile (the
  // ladder ranks the team), singles → their ladder profile.
  const openPlayer = (userId?: string) => {
    if (!userId) return;
    if (!isDoubles) {
      const participant = participantByUserId[userId];
      if (participant) {
        navigation.navigate("PlayerDetails", { selectedPlayer: participant, ladderId });
        return;
      }
    }
    navigation.navigate("UserProfile", { userId });
  };

  const openTeam = (teamId?: string) => {
    if (teamId) navigation.navigate("TeamDetails", { teamId });
  };

  const renderCheckinRow = (
    player: ParticipantProfile,
    onPress: () => void,
    nested = false,
  ) => {
    const xp = player.profileDetail?.XP ?? 0;
    const rankLevel = findRankIndex(xp) + 1;
    // Reflect the real check-in record — a walkover completes the match without
    // anyone checking in, so completion alone must not imply checked-in.
    const isCheckedIn = hasUserCheckedIn(match, player.userId);
    return (
      <PlayerRow
        key={player.userId}
        activeOpacity={0.7}
        nested={nested}
        onPress={onPress}
        testID={`checkin-${player.userId}`}
      >
        <Avatar
          source={
            player.profileImage ? { uri: player.profileImage } : ccDefaultImage
          }
        />
        <PlayerName numberOfLines={1}>{formatDisplayName(player)}</PlayerName>
        <StatusBadge isCheckedIn={isCheckedIn}>
          <Dot isCheckedIn={isCheckedIn} />
          <CheckText isCheckedIn={isCheckedIn}>
            {isCheckedIn ? "Checked In" : "Not checked In"}
          </CheckText>
        </StatusBadge>
        <MedalCol>
          <MedalDisplay xp={xp} size={40} />
          <RankLevel>{rankLevel}</RankLevel>
        </MedalCol>
        <Ionicons name="chevron-forward" size={16} color="#46596e" />
      </PlayerRow>
    );
  };

  return (
    <Screen>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingVertical: 20, paddingBottom: 40 }}
      >
        <PaddedBlock>
          <CheckinHeader>
            <BlockTitle>Check-in</BlockTitle>
            {isDoubles ? (
              <CollapseToggle
                activeOpacity={0.7}
                onPress={toggleCheckin}
                testID="checkin-collapse-toggle"
              >
                <Ionicons
                  name={checkinCollapsed ? "chevron-down" : "chevron-up"}
                  size={20}
                  color="#9fb8c8"
                />
              </CollapseToggle>
            ) : null}
          </CheckinHeader>

          {players.length === 0 ? (
            <MutedText>Waiting for an opponent to accept.</MutedText>
          ) : hasTwoTeams ? (
            <PlayerList>
              {matchTeams.map((mt) => {
                const teamDoc = ladderTeamByKey[mt.teamKey];
                const roster = mt.playerIds
                  .map((id) => players.find((p) => p.userId === id))
                  .filter((p): p is ParticipantProfile => !!p);
                return (
                  <TeamGroup key={mt.teamKey}>
                    <TeamHeader
                      activeOpacity={0.8}
                      onPress={() => openTeam(mt.teamId)}
                      testID={`checkin-team-${mt.teamId}`}
                    >
                      {teamDoc?.teamProfilePic ? (
                        <TeamAvatar source={{ uri: teamDoc.teamProfilePic }} />
                      ) : (
                        <TeamAvatarPlaceholder>
                          <Ionicons name="people" size={18} color="#00A2FF" />
                        </TeamAvatarPlaceholder>
                      )}
                      <TeamHeaderName numberOfLines={1}>
                        {teamName(teamDoc)}
                      </TeamHeaderName>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color="#46596e"
                      />
                    </TeamHeader>
                    {!checkinCollapsed
                      ? roster.map((player) =>
                          renderCheckinRow(
                            player,
                            () => openPlayer(player.userId),
                            true,
                          ),
                        )
                      : null}
                  </TeamGroup>
                );
              })}
            </PlayerList>
          ) : (
            <PlayerList>
              {players.map((player) =>
                renderCheckinRow(player, () => openPlayer(player.userId)),
              )}
            </PlayerList>
          )}
        </PaddedBlock>

        <MatchScoreBar
          label="Total score"
          leftNames={leftNames}
          rightNames={rightNames}
          leftScore={score.user}
          rightScore={score.opponent}
          outcome={viewerOutcome}
          style={{ marginHorizontal: 20, marginBottom: 16 }}
        />

        {ratingClosesAt && userHasRated !== null ? (
          <RateRow>
            <RateButton
              testID="lobby-rate-opponent"
              onPress={() =>
                navigation.navigate("MatchFeedback", {
                  ladderId,
                  matchId: match.ladderMatchId,
                  ladderName,
                })
              }
            >
              <Ionicons name="star" size={16} color="#F5C518" />
              <RateText>
                {ratingOpen && !userHasRated
                  ? isDoubles
                    ? "Rate Team"
                    : "Rate Player"
                  : "See feedback"}
              </RateText>
            </RateButton>
            {ratingOpen && !userHasRated ? <RateHint>{ratingHint}</RateHint> : null}
          </RateRow>
        ) : null}

        <GamesHeader>
          <BlockTitle>Games</BlockTitle>
          {!allCheckedIn ? (
            <StatusChip testID="lobby-games-locked">
              <Ionicons name="lock-closed" size={12} color="#9fb8c8" />
              <StatusChipText>Locked until all players check in</StatusChipText>
            </StatusChip>
          ) : null}
        </GamesHeader>

        <GamesList isLocked={gamesLocked}>
          {gamesWithPlayers.map((game) => {
            const isReported =
              !!game.result || (game.approvalStatus ?? "") !== "";
            return (
              <FixtureGameItem
                key={game.gameNumber}
                testID={`ladder-game-${game.gameId}`}
                game={game}
                tournamentType={
                  isDoubles ? LADDER_TYPE.DOUBLES : LADDER_TYPE.SINGLES
                }
                onPress={handleGamePress}
                innerRef={(node: View | null) => {
                  if (node) gameRefs.current[game.gameId] = node;
                }}
                glowAnim={glowAnim}
                isHighlighted={game.gameId === highlightedGameId}
                glowColor={highlightColor}
                footer={
                  <GameCpStrip
                    cp={getUserGameCp(game, currentUserId)}
                    testID={`ladder-game-cp-${game.gameNumber}`}
                  />
                }
                locked={
                  !gamesLocked &&
                  !isReported &&
                  (!isParticipant || game.gameId !== reportableGameId)
                }
              />
            );
          })}
        </GamesList>
      </ScrollView>

      <InfoModal
        visible={resultsClosedVisible}
        onClose={() => setResultsClosedVisible(false)}
        title="Ladder results have closed"
        description={`Results closed on ${shortDate(seasonClose?.resultsDeadline)} to make the standings final for the playoffs, so no more games can be reported. Playoffs start on ${shortDate(seasonClose?.playoffStartsAt)}.`}
        ctaLabel="OK"
        onCtaPress={() => setResultsClosedVisible(false)}
        icon="lock-closed-outline"
        testID="results-closed-modal"
      />
      <AddTournamentGameModal
        visible={gameModalVisible}
        game={selectedGame}
        tournamentType={isDoubles ? LADDER_TYPE.DOUBLES : LADDER_TYPE.SINGLES}
        currentUser={currentUser ?? null}
        tournamentName={match.court?.courtName ?? "Ladder match"}
        tournamentId=""
        ladder={{
          ladderId,
          matchId: match.ladderMatchId,
          name: match.court?.courtName ?? "Ladder match",
        }}
        onClose={() => {
          setGameModalVisible(false);
          setSelectedGame(null);
        }}
      />
    </Screen>
  );
};

const RateRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  marginHorizontal: 20,
  marginBottom: 16,
});

const RateButton = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  borderWidth: 1.5,
  borderColor: "#00A2FF",
  borderRadius: 12,
  paddingHorizontal: 14,
  paddingVertical: 8,
});

const RateText = styled.Text({ color: "white", fontWeight: "bold", fontSize: 14 });

const RateHint = styled.Text({ color: "#9fb8c8", fontSize: 12 });

export default GameLobby;

const Screen = styled.View({
  flex: 1,
});

const PaddedBlock = styled.View({
  marginHorizontal: 20,
  marginBottom: 20,
  gap: 12,
});

const CheckinHeader = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
});

const CollapseToggle = styled.TouchableOpacity({
  marginRight: 4,
  padding: 4,
  borderRadius: 20,
  borderWidth: 1,
  borderColor: "#9fb8c8",
});

const BlockTitle = styled.Text({
  color: "#ffffff",
  fontSize: 16,
  fontWeight: "bold",
});

const MutedText = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
});

const PlayerList = styled.View({});

const PlayerRow = styled.TouchableOpacity<{ nested?: boolean }>(
  ({ nested }: { nested?: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingLeft: nested ? 12 : 0,
    marginLeft: nested ? 8 : 0,
    borderLeftWidth: nested ? 2 : 0,
    borderLeftColor: "#1b2c40",
    borderBottomWidth: 1,
    borderBottomColor: "rgb(9, 33, 62)",
    borderTopWidth: nested ? 0 : 1,
    borderTopColor: "rgb(9, 33, 62)",
  }),
);

const TeamGroup = styled.View({
  marginBottom: 8,
});

const TeamHeader = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 11,
  paddingVertical: 11,
  paddingHorizontal: 12,
  marginTop: 8,
  borderRadius: 12,
  backgroundColor: "rgba(0, 162, 255, 0.07)",
  borderWidth: 1,
  borderColor: "rgba(0, 162, 255, 0.35)",
});

const TeamAvatar = styled.Image({
  width: 34,
  height: 34,
  borderRadius: 10,
  backgroundColor: "#0a1929",
});

const TeamAvatarPlaceholder = styled.View({
  width: 34,
  height: 34,
  borderRadius: 10,
  backgroundColor: "#0a1929",
  borderWidth: 1,
  borderColor: "rgba(0, 162, 255, 0.35)",
  justifyContent: "center",
  alignItems: "center",
});

const TeamHeaderName = styled.Text({
  flex: 1,
  minWidth: 0,
  color: "#ffffff",
  fontSize: 14,
  fontWeight: "bold",
});

const Avatar = styled.Image({
  width: 42,
  height: 42,
  borderRadius: 21,
  backgroundColor: "rgb(9, 33, 62)",
});

const MedalCol = styled.View({
  alignItems: "center",
  justifyContent: "center",
});

const RankLevel = styled.Text({
  fontSize: 10,
  fontWeight: "bold",
  color: "#ffffff",
  marginTop: 2,
});

const PlayerName = styled.Text({
  flex: 1,
  minWidth: 0,
  color: "#ffffff",
  fontSize: 14,
  fontWeight: "bold",
});

const StatusBadge = styled.View<{ isCheckedIn: boolean }>(
  ({ isCheckedIn }: { isCheckedIn: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: isCheckedIn ? "#0c3d24" : "#3d2c07",
  }),
);

const CheckText = styled.Text<{ isCheckedIn: boolean }>(
  ({ isCheckedIn }: { isCheckedIn: boolean }) => ({
    color: isCheckedIn ? "#5ef0a6" : "#ffc266",
    fontSize: 9,
    fontWeight: "700",
  }),
);

const Dot = styled.View<{ isCheckedIn: boolean }>(
  ({ isCheckedIn }: { isCheckedIn: boolean }) => ({
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: isCheckedIn ? "#00C853" : "#FFA500",
    shadowColor: isCheckedIn ? "#00C853" : "#FFA500",
    shadowOpacity: 0.9,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  }),
);

const GamesHeader = styled.View({
  marginHorizontal: 20,
  marginBottom: 12,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
});

const StatusChip = styled.View<{ completed?: boolean; forfeit?: boolean }>(
  ({ completed, forfeit }: { completed?: boolean; forfeit?: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: forfeit
      ? "rgba(255, 165, 0, 0.12)"
      : completed
        ? "#0c3d24"
        : "rgba(255, 255, 255, 0.06)",
  }),
);

const StatusChipText = styled.Text<{ completed?: boolean; forfeit?: boolean }>(
  ({ completed, forfeit }: { completed?: boolean; forfeit?: boolean }) => ({
    color: forfeit ? "#FFA500" : completed ? "#5ef0a6" : "#9fb8c8",
    fontSize: 11,
    fontWeight: "600",
  }),
);

const GamesList = styled.View<{ isLocked: boolean }>(
  ({ isLocked }: { isLocked: boolean }) => ({
    opacity: isLocked ? 0.5 : 1,
  }),
);
