import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";
import {
  useNavigation,
  useRoute,
  RouteProp,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";
import {
  sortLadderParticipantsByPlacement,
  sortLadderTeamsByPlacement,
} from "@shared/helpers";
import type { ScoreboardProfile, TeamStats } from "@shared/types";

import { LadderContext } from "../../../context/LadderContext";
import { UserContext } from "../../../context/UserContext";
import { enrichPlayers } from "../../../helpers/enrichPlayers";
import { formatDisplayName } from "../../../helpers/formatDisplayName";
import {
  getLadderPlayerRating,
  getLadderTeamRating,
  type RatedProfile,
} from "../../../helpers/playerRatings";
import PaginatedList from "../../../components/PaginatedList";
import PerformanceRow from "../../../components/performance/Player/PerformanceRow";
import LoadingOverlay from "../../../components/LoadingOverlay";

type StandingsMode = "players" | "teams";

interface LadderStandingsParams {
  ladderId: string;
  mode: StandingsMode;
  ladderName?: string;
}

type RankedParticipant = ScoreboardProfile & { rank: number; ladderRating?: number | null };
type RankedTeam = TeamStats & { rank: number; ladderRating?: number | null };

const LadderStandings: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route =
    useRoute<RouteProp<Record<string, LadderStandingsParams>, string>>();
  const { ladderId, mode, ladderName } = route.params;

  const { fetchLadderParticipants, fetchLadderTeams } =
    useContext(LadderContext);
  const { getUserById } = useContext(UserContext);

  const [participants, setParticipants] = useState<ScoreboardProfile[]>([]);
  const [teams, setTeams] = useState<TeamStats[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (mode === "teams") {
          const rows = await fetchLadderTeams(ladderId);
          if (active) setTeams(rows);
        } else {
          const rows = await fetchLadderParticipants(ladderId);
          if (active) setParticipants(rows);
        }
      } catch (error) {
        console.error("[LadderStandings] Failed to load standings:", error);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [ladderId, mode, fetchLadderParticipants, fetchLadderTeams]);

  // Rank the full list once (0-win entrants unranked, appended below), stamping
  // each row's placement so search can't shuffle the numbering.
  const orderedPlayers = useMemo<RankedParticipant[]>(() => {
    const ranked = sortLadderParticipantsByPlacement(participants);
    const rankedIds = new Set(ranked.map((p) => p.userId));
    const unranked = participants.filter((p) => !rankedIds.has(p.userId));
    return [...ranked, ...unranked].map((p, index) => ({
      ...p,
      rank: index < ranked.length ? index + 1 : 0,
    }));
  }, [participants]);

  const orderedTeams = useMemo<RankedTeam[]>(() => {
    const valid = teams.filter((t) => t.teamKey && Array.isArray(t.team));
    const ranked = sortLadderTeamsByPlacement(valid);
    const rankedKeys = new Set(ranked.map((t) => t.teamKey));
    const unranked = valid.filter((t) => !rankedKeys.has(t.teamKey));
    return [...ranked, ...unranked].map((t, index) => ({
      ...t,
      rank: index < ranked.length ? index + 1 : 0,
    }));
  }, [teams]);

  const fetchPlayerPage = useCallback(
    async (page: number, pageSize: number, search: string) => {
      const query = (search ?? "").toLowerCase();
      const filtered = query
        ? orderedPlayers.filter((p) =>
            (formatDisplayName(p) || p.username || "")
              .toLowerCase()
              .includes(query),
          )
        : orderedPlayers;
      const start = (page - 1) * pageSize;
      const slice = filtered.slice(start, start + pageSize);
      const enriched = (await enrichPlayers(getUserById, slice)) as (RankedParticipant &
        RatedProfile)[];
      return {
        items: enriched.map((player) => ({
          ...player,
          ladderRating: getLadderPlayerRating(player, ladderId, player).overall,
        })),
        totalItems: filtered.length,
        totalPages: Math.ceil(filtered.length / pageSize),
      };
    },
    [orderedPlayers, getUserById, ladderId],
  );

  const fetchTeamPage = useCallback(
    async (page: number, pageSize: number, search: string) => {
      const query = (search ?? "").toLowerCase();
      const filtered = query
        ? orderedTeams.filter((t) =>
            (t.team ?? []).join(" ").toLowerCase().includes(query),
          )
        : orderedTeams;
      const start = (page - 1) * pageSize;
      const slice = filtered.slice(start, start + pageSize);
      const items = await Promise.all(
        slice.map(async (team) => {
          const profiles = await Promise.all(
            (team.playerIds ?? []).map((id) => getUserById(id)),
          );
          return {
            ...team,
            ladderRating: getLadderTeamRating(profiles, ladderId, team).overall,
          };
        }),
      );
      return {
        items,
        totalItems: filtered.length,
        totalPages: Math.ceil(filtered.length / pageSize),
      };
    },
    [orderedTeams, getUserById, ladderId],
  );

  const renderPlayer = useCallback(
    ({ item }: { item: RankedParticipant }) => (
      <PerformanceRow
        player={item}
        rank={item.rank}
        ladder
        rating={item.ladderRating ?? null}
        onPress={(p: ScoreboardProfile) =>
          navigation.navigate("PlayerDetails", { selectedPlayer: p, ladderId })
        }
      />
    ),
    [navigation, ladderId],
  );

  const renderTeam = useCallback(
    ({ item }: { item: RankedTeam }) => (
      <PerformanceRow
        team={item}
        rank={item.rank}
        ladder
        rating={item.ladderRating ?? null}
        onPress={(team: TeamStats) =>
          navigation.navigate("TeamDetails", { team, ladderId })
        }
      />
    ),
    [navigation, ladderId],
  );

  const isTeams = mode === "teams";
  const title = ladderName ?? "Standings";

  return (
    <Screen testID="ladder-standings-screen">
      <Header>
        <BackButton
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle numberOfLines={1}>{title}</HeaderTitle>
        <HeaderSpacer />
      </Header>

      {loading ? (
        <LoadingOverlay visible loadingText="Standings" />
      ) : isTeams ? (
        <PaginatedList
          fetchPage={fetchTeamPage}
          renderItem={renderTeam}
          keyExtractor={(team: RankedTeam, index: number) =>
            (team.team ?? []).join("-") + index
          }
          searchPlaceholder="Search teams..."
          countLabel={(total: number) => `${total} teams`}
          emptyText="No teams yet"
        />
      ) : (
        <PaginatedList
          fetchPage={fetchPlayerPage}
          renderItem={renderPlayer}
          keyExtractor={(player: RankedParticipant) => player.userId ?? ""}
          searchPlaceholder="Search players..."
          countLabel={(total: number) => `${total} players`}
          emptyText="No players yet"
        />
      )}


    </Screen>
  );
};

const Screen = styled.View({
  flex: 1,
  backgroundColor: "rgb(3, 16, 31)",
});

const Header = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingHorizontal: 16,
  paddingTop: 20,
  paddingBottom: 12,
});

const BackButton = styled.TouchableOpacity({
  width: 32,
  justifyContent: "center",
});

const HeaderTitle = styled.Text({
  flex: 1,
  textAlign: "center",
  color: "white",
  fontSize: 18,
  fontWeight: "bold",
});

const HeaderSpacer = styled.View({
  width: 32,
});

export default LadderStandings;
