import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NavigationProp, ParamListBase } from "@react-navigation/native";
import styled from "styled-components/native";

import type { Ladder, LadderMatch, LadderPlayoffTie } from "@shared/types";

import { UserContext } from "../../../../context/UserContext";
import { LadderContext } from "../../../../context/LadderContext";
import {
  getMyScheduleMatches,
  sortScheduleMatches,
} from "../../../../helpers/ladderScheduleMatches";
import {
  ALL_DAYS_KEY,
  buildScheduleDayTabs,
  filterMatchesByDay,
  todayDayKey,
} from "../../../../helpers/ladderDayTabs";
import MatchCard from "../../../../components/ladder/MatchCard";
import { useLadderMatchBonuses } from "../../../../hooks/useLadderMatchBonuses";
import ActionPlaceholder from "../../../../components/ActionPlaceholder";
import { findUserPlayoffTie } from "../../../../helpers/ladderPlayoffTies";
import LineTabs from "../../../../components/LineTabs";
import GameGlow from "../../../../components/GameCardGlow";
import { useFixturesScrollToGame } from "../../../../components/Tournaments/Fixtures/useFixturesScrollToGame";
import {
  LADDER_PENDING_GLOW,
  LADDER_PLAYABLE_GLOW,
  getLadderMatchTargetGame,
} from "../../../../helpers/ladderCompetitionEntry";
import { SkeletonWrapper } from "../../../../components/Skeletons/SkeletonComponents";

interface ScheduleProps {
  ladder: Ladder;
  highlightMatchId?: string;
  highlightColor?: string;
  onOpenPlayoffs?: () => void;
}

const SKELETON_ROWS = [0, 1, 2];

const Schedule: React.FC<ScheduleProps> = ({
  ladder,
  highlightMatchId,
  highlightColor = LADDER_PLAYABLE_GLOW,
  onOpenPlayoffs,
}) => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { currentUser } = useContext(UserContext);
  const { fetchLadderMatches, subscribeToLadderPlayoffTies } =
    useContext(LadderContext);
  const [playoffTies, setPlayoffTies] = useState<LadderPlayoffTie[]>([]);

  const [matches, setMatches] = useState<LadderMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<string>(ALL_DAYS_KEY);

  const dayTabs = useMemo(() => buildScheduleDayTabs(matches), [matches]);
  const todayKey = useMemo(() => todayDayKey(), []);
  const visibleMatches = useMemo(
    () => sortScheduleMatches(filterMatchesByDay(matches, selectedDay)),
    [matches, selectedDay],
  );

  const userId = currentUser?.userId;
  const bonusesFor = useLadderMatchBonuses(ladder, userId);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        setLoading(true);
        try {
          const all = await fetchLadderMatches(ladder.ladderId);
          if (active) setMatches(getMyScheduleMatches(all, userId ?? ""));
        } catch (error) {
          console.error("Error loading schedule matches:", error);
          if (active) setMatches([]);
        } finally {
          if (active) setLoading(false);
        }
      };
      load();
      return () => {
        active = false;
      };
    }, [fetchLadderMatches, ladder.ladderId, userId]),
  );

  const {
    scrollRef,
    gameRefs: cardRefs,
    highlightedGameId: glowMatchId,
    glowAnim,
  } = useFixturesScrollToGame(loading ? undefined : highlightMatchId);

  useEffect(
    () =>
      subscribeToLadderPlayoffTies(ladder.ladderId, setPlayoffTies, () =>
        setPlayoffTies([]),
      ),
    [ladder.ladderId, subscribeToLadderPlayoffTies],
  );

  const userPlayoffTie = useMemo(
    () => findUserPlayoffTie(playoffTies, userId),
    [playoffTies, userId],
  );

  const playoffCard = userPlayoffTie ? (
    <ActionPlaceholder
      message="Congratulations on reaching playoffs! Please find your next game in the Playoffs tab"
      icon="trophy"
      accentColor="#FFC800"
      backgroundColor="rgba(255, 200, 0, 0.08)"
      onPress={() => onOpenPlayoffs?.()}
      testID="schedule-playoff-placeholder"
    />
  ) : null;

  const handleOpenMatch = (match: LadderMatch) => {
    const targetGame = getLadderMatchTargetGame(match, userId ?? "");
    navigation.navigate("MatchDetails", {
      ladderId: ladder.ladderId,
      matchId: match.ladderMatchId,
      match,
      ladderType: ladder.ladderType,
      ladderName: ladder.name,
      highlightGameId: targetGame?.id,
      highlightColor: targetGame?.awaitingApproval
        ? LADDER_PENDING_GLOW
        : LADDER_PLAYABLE_GLOW,
    });
  };

  if (loading) {
    return (
      <Container testID="schedule-loading">
        {SKELETON_ROWS.map((row) => (
          <SkeletonWrapper
            key={row}
            show
            height={116}
            width="100%"
            radius={10}
          />
        ))}
      </Container>
    );
  }

  if (matches.length === 0 && playoffCard) {
    return <Container testID="schedule-list">{playoffCard}</Container>;
  }

  if (matches.length === 0) {
    return (
      <EmptyState testID="schedule-empty">
        <EmptyTitle>No scheduled matches yet</EmptyTitle>
        <EmptyBody>
          Accept a match from Matchmaking and it&apos;ll show up here.
        </EmptyBody>
      </EmptyState>
    );
  }

  return (
    <Container testID="schedule-list">
      <TabsRow>
        <AllTab
          isActive={selectedDay === ALL_DAYS_KEY}
          activeOpacity={0.8}
          onPress={() => setSelectedDay(ALL_DAYS_KEY)}
          testID="schedule-all-tab"
        >
          <AllTabText isActive={selectedDay === ALL_DAYS_KEY}>All</AllTabText>
        </AllTab>
        <DayTabsWrap>
          <LineTabs
            scrollable
            fontSize={13}
            tabs={dayTabs}
            activeTab={selectedDay}
            onTabPress={setSelectedDay}
            highlightKey={todayKey}
            scrollToKey={todayKey}
          />
        </DayTabsWrap>
      </TabsRow>
      <ListScroll
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingBottom: 20 }}
      >
        {playoffCard}
        {visibleMatches.map((match) => (
          <CardWrap
            key={match.ladderMatchId}
            ref={(node: View | null) => {
              if (node) cardRefs.current[match.ladderMatchId] = node;
              else delete cardRefs.current[match.ladderMatchId];
            }}
          >
            <MatchCard
              testID={`schedule-card-${match.ladderMatchId}`}
              match={match}
              onPress={handleOpenMatch}
              currentUserId={userId}
              showProgress
              bonuses={bonusesFor(match)}
            />
            {glowMatchId === match.ladderMatchId && (
              <GameGlow glowAnim={glowAnim} color={highlightColor} />
            )}
          </CardWrap>
        ))}
      </ListScroll>
    </Container>
  );
};

export default Schedule;

const Container = styled.View({
  flex: 1,
  paddingHorizontal: 20,
  paddingTop: 4,
  paddingBottom: 20,
  gap: 12,
});

const TabsRow = styled.View({
  flexDirection: "row",
  alignItems: "flex-start",
});

const DayTabsWrap = styled.View({
  flex: 1,
  minWidth: 0,
});

const AllTab = styled.TouchableOpacity<{ isActive: boolean }>(
  ({ isActive }: { isActive: boolean }) => ({
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 10,
    borderBottomWidth: 2,
    borderBottomColor: isActive ? "#00A2FF" : "rgb(9, 33, 62)",
    justifyContent: "center",
    alignItems: "center",
  }),
);

const AllTabText = styled.Text<{ isActive: boolean }>(
  ({ isActive }: { isActive: boolean }) => ({
    fontSize: 13,
    fontWeight: "bold",
    color: isActive ? "#fff" : "#aaa",
  }),
);

const ListScroll = styled.ScrollView({
  flex: 1,
  // Pull the cards up under the day strip: LineTabs adds its own marginBottom
  // (a shared component we don't touch), which left too big a gap here.
  marginTop: -20,
});

const CardWrap = styled.View({
  position: "relative",
});

const EmptyState = styled.View({
  paddingVertical: 60,
  paddingHorizontal: 20,
  alignItems: "center",
  gap: 8,
});

const EmptyTitle = styled.Text({
  color: "#e2e8f0",
  fontSize: 16,
  fontWeight: "bold",
});

const EmptyBody = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
  textAlign: "center",
});
