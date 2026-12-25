import { TEAM_JOIN_FAILURE_MESSAGES } from "../../../helpers/teamJoinFailureMessages";
import React, { useCallback, useContext, useState } from "react";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";
import {
  useNavigation,
  useRoute,
  useFocusEffect,
  StackActions,
  RouteProp,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";

import { TEAM_STATUS } from "@shared";
import type { Ladder, TeamStats } from "@shared/types";
import { UserContext } from "../../../context/UserContext";
import { LadderContext } from "../../../context/LadderContext";
import { PopupContext } from "../../../context/PopupContext";
import TeamListSkeleton from "../../../components/Skeletons/TeamListSkeleton";
import { checkLadderEligibility } from "../../../helpers/ladderEligibility";
import {
  getLadderEntryShare,
  isCashLadder,
  isLadderInactivityRemovedUser,
} from "@shared/helpers";
import { formatCurrency } from "../../../helpers/formatCurrency";
import { useLadderTeamEntry } from "../../../hooks/useLadderTeamEntry";
import { useSingleFlight } from "../../../hooks/useSingleFlight";
import type { LadderTeamShareOutcome } from "../../../hooks/useLadderTeamEntry";

interface SelectDoublesTeamParams {
  ladder: Ladder;
}

const teamLabel = (team: TeamStats): string =>
  team.teamName?.trim() || (team.team ?? []).join(" & ");

const SelectDoublesTeam: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route =
    useRoute<RouteProp<Record<string, SelectDoublesTeamParams>, string>>();
  const { ladder } = route.params;

  const { currentUser } = useContext(UserContext);
  const { fetchUserTeams, joinLadderAsTeam } = useContext(LadderContext);
  const { showBottomToast } = useContext(PopupContext);

  const [teams, setTeams] = useState<TeamStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const { busy: joining, run } = useSingleFlight();
  const { payShareAndJoin } = useLadderTeamEntry();
  const isPaid = isCashLadder(ladder);

  const loadTeams = useCallback(async () => {
    if (!currentUser?.userId) {
      setTeams([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setTeams(await fetchUserTeams(currentUser.userId));
    } catch (error) {
      console.error("[SelectDoublesTeam] Failed to load teams:", error);
      setTeams([]);
    } finally {
      setLoading(false);
    }
  }, [currentUser?.userId, fetchUserTeams]);

  useFocusEffect(
    useCallback(() => {
      loadTeams();
    }, [loadTeams]),
  );

  const selectedTeam =
    teams.find((team) => team.teamKey === selectedKey) ?? null;
  const share =
    isPaid && currentUser?.userId
      ? getLadderEntryShare({
          entryFee: ladder.entryFee,
          playerIds: selectedTeam?.playerIds ?? [currentUser.userId, ""],
          userId: currentUser.userId,
        })
      : null;

  const goToLadder = () =>
    navigation.dispatch(
      StackActions.replace("Ladder", {
        ladderId: ladder.ladderId,
        tab: "Matchmaking",
      }),
    );

  const handleShareOutcome = (outcome: LadderTeamShareOutcome) => {
    switch (outcome.status) {
      case "joined":
        showBottomToast("Joined the ladder", "success");
        goToLadder();
        return;
      case "awaitingPartner":
      case "processing":
        navigation.dispatch(
          StackActions.replace("LadderTeamEntry", {
            ladderId: ladder.ladderId,
          }),
        );
        return;
      case "joinFailed":
        showBottomToast(
          `${TEAM_JOIN_FAILURE_MESSAGES[outcome.reason ?? ""] ?? "Couldn't join the ladder."}${
            outcome.refunded ? " You've both been refunded." : ""
          }`,
          "error",
        );
        return;
      case "failed":
        showBottomToast(outcome.message, "error");
        return;
      default:
        return;
    }
  };

  const handleJoin = () =>
    run(async () => {
      if (!selectedTeam) return;
      const removedMember = (selectedTeam.playerIds ?? []).some((userId) =>
        isLadderInactivityRemovedUser(ladder, userId),
      );
      if (removedMember) {
        showBottomToast(
          "A member of this team was removed from this ladder for inactivity, so the team can't join until next season.",
          "error",
        );
        return;
      }
      const ineligible = await checkLadderEligibility(ladder);
      if (ineligible) {
        showBottomToast(ineligible, "error");
        return;
      }
      if (isPaid) {
        handleShareOutcome(
          await payShareAndJoin(ladder.ladderId, selectedTeam),
        );
        return;
      }
      const { success, conflict, reason } = await joinLadderAsTeam(
        ladder.ladderId,
        selectedTeam,
      );
      if (success) {
        showBottomToast("Joined the ladder", "success");
        goToLadder();
      } else if (conflict) {
        showBottomToast(
          "A member of this team is already in the ladder.",
          "error",
        );
      } else {
        showBottomToast(
          (reason && TEAM_JOIN_FAILURE_MESSAGES[reason]) ||
            "Couldn't join. Please try again.",
          "error",
        );
      }
    });

  const renderTeam = (item: TeamStats) => {
    const isPending = item.status === TEAM_STATUS.PENDING;
    const hasPartner =
      (item.playerIds?.length ?? (item.team ?? []).length) >= 2;
    const isSelected = item.teamKey === selectedKey;
    return (
      <TeamRow
        key={item.teamKey}
        isSelected={isSelected}
        isPending={isPending}
        activeOpacity={isPending ? 1 : 0.85}
        onPress={() => !isPending && setSelectedKey(item.teamKey)}
        testID={`select-team-${item.teamKey}`}
      >
        <TeamIcon>
          <Ionicons name="people" size={20} color="#00A2FF" />
        </TeamIcon>
        <TeamInfo>
          <TeamName numberOfLines={1}>{teamLabel(item)}</TeamName>
          <TeamMembers numberOfLines={1}>
            {isPending
              ? hasPartner
                ? "Waiting for partner to accept"
                : "No partner yet"
              : (item.team ?? []).join(" • ")}
          </TeamMembers>
        </TeamInfo>
        {isPending ? (
          <Ionicons
            name={hasPartner ? "time-outline" : "person-add-outline"}
            size={20}
            color="#FAB234"
          />
        ) : (
          <Ionicons
            name={isSelected ? "radio-button-on" : "radio-button-off"}
            size={22}
            color={isSelected ? "#00A2FF" : "#4A5A6A"}
          />
        )}
        <OpenTeamButton
          onPress={() =>
            navigation.navigate(
              "TeamDetails",
              item.teamId
                ? { teamId: item.teamId, ladder }
                : { team: item, ladder },
            )
          }
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          testID={`open-team-${item.teamKey}`}
        >
          <Ionicons name="chevron-forward" size={20} color="#4A5A6A" />
        </OpenTeamButton>
      </TeamRow>
    );
  };

  return (
    <Screen>
      <Header>
        <BackButton
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          testID="select-team-back"
        >
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle numberOfLines={1}>Select Team</HeaderTitle>
        <HeaderSpacer />
      </Header>

      <Body
        contentContainerStyle={{ paddingBottom: 20, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        <LadderName numberOfLines={1}>{ladder.name}</LadderName>
        <SubText>
          Pick the team you want to enter into this doubles ladder.
        </SubText>

        {loading ? (
          <TeamListSkeleton />
        ) : teams.length === 0 ? (
          <EmptyText>
            You don&apos;t have any teams yet. Create one to get started.
          </EmptyText>
        ) : (
          <TeamList>{teams.map(renderTeam)}</TeamList>
        )}

        <CreateLink
          onPress={() => navigation.navigate("CreateTeam", { ladder })}
          activeOpacity={0.85}
          testID="select-team-create"
        >
          <Ionicons name="add" size={18} color="#00A2FF" />
          <CreateLinkText>Create new team</CreateLinkText>
        </CreateLink>
      </Body>

      <Footer>
        {share && (
          <ShareText testID="select-team-share-price">
            You pay {formatCurrency(share.total, ladder.currencyType)}: your
            half of the {formatCurrency(ladder.entryFee, ladder.currencyType)}{" "}
            team entry plus a{" "}
            {formatCurrency(share.platformFee, ladder.currencyType)} platform
            fee. Your partner pays their own half, and your team joins once you
            have both paid.
          </ShareText>
        )}
        <JoinButton
          onPress={handleJoin}
          disabled={!selectedTeam || joining}
          isDisabled={!selectedTeam || joining}
          activeOpacity={0.85}
          testID="select-team-join"
        >
          <JoinButtonText>
            {joining
              ? "Joining…"
              : share
                ? `Pay ${formatCurrency(share.total, ladder.currencyType)}`
                : "Join Ladder"}
          </JoinButtonText>
        </JoinButton>
      </Footer>
    </Screen>
  );
};

export default SelectDoublesTeam;

const Screen = styled.View({
  flex: 1,
  backgroundColor: "rgb(3, 16, 31)",
  paddingHorizontal: 20,
});

const Header = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingTop: 20,
  paddingBottom: 12,
});

const Body = styled.ScrollView({
  flex: 1,
});

const TeamList = styled.View({
  paddingVertical: 12,
  gap: 10,
});

const Footer = styled.View({
  paddingTop: 12,
  paddingBottom: 28,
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

const LadderName = styled.Text({
  color: "#e2e8f0",
  fontSize: 20,
  fontWeight: "bold",
  marginTop: 8,
});

const SubText = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
  marginTop: 6,
  marginBottom: 8,
});

const EmptyText = styled.Text({
  color: "#9fb8c8",
  fontSize: 14,
  textAlign: "center",
  paddingVertical: 24,
});

const TeamRow = styled.TouchableOpacity<{
  isSelected: boolean;
  isPending: boolean;
}>(
  ({ isSelected, isPending }: { isSelected: boolean; isPending: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "#0a1929",
    borderWidth: 1,
    borderColor: isSelected ? "#00A2FF" : "#1a2b3d",
    opacity: isPending ? 0.55 : 1,
  }),
);

const OpenTeamButton = styled.TouchableOpacity({
  paddingLeft: 4,
  justifyContent: "center",
});

const TeamIcon = styled.View({
  width: 36,
  height: 36,
  borderRadius: 18,
  backgroundColor: "rgba(0, 162, 255, 0.1)",
  justifyContent: "center",
  alignItems: "center",
});

const TeamInfo = styled.View({
  flex: 1,
});

const TeamName = styled.Text({
  color: "#e2e8f0",
  fontSize: 15,
  fontWeight: "600",
});

const TeamMembers = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
  marginTop: 2,
});

const CreateLink = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  paddingVertical: 14,
  marginTop: 16,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: "#00A2FF",
});

const CreateLinkText = styled.Text({
  color: "#00A2FF",
  fontSize: 15,
  fontWeight: "bold",
});

const JoinButton = styled.TouchableOpacity<{ isDisabled: boolean }>(
  ({ isDisabled }: { isDisabled: boolean }) => ({
    width: "100%",
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: isDisabled ? "#1e3a52" : "#00A2FF",
    alignItems: "center",
    opacity: isDisabled ? 0.7 : 1,
  }),
);

const ShareText = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
  lineHeight: 17,
  marginBottom: 10,
});

const JoinButtonText = styled.Text({
  color: "#ffffff",
  fontSize: 16,
  fontWeight: "bold",
});
