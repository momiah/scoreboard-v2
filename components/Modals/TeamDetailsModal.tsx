import React, { useContext, useEffect, useState } from "react";
import { View, Modal, Alert } from "react-native";
import styled from "styled-components/native";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import {
  useNavigation,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";

import { TEAM_STATUS, notificationTypes } from "@shared";
import type { Ladder, TeamStats, TeamMember } from "@shared/types";
import { LadderContext } from "../../context/LadderContext";
import { UserContext } from "../../context/UserContext";
import { PopupContext } from "../../context/PopupContext";
import { formatDisplayName } from "@/helpers/formatDisplayName";
import MatchMedals from "../performance/MatchMedals";
import AnimateNumberUntyped from "../performance/AnimateNumber";

const AnimateNumber = AnimateNumberUntyped as React.ComponentType<{
  number: number;
  fontSize?: number;
  progressBar?: boolean;
  testID?: string;
}>;
import ResultLog from "../performance/ResultLog";
import MedalProgress from "../performance/MedalProgress";
import TeamDetailsSkeleton from "../Skeletons/TeamDetailsSkeleton";
import { LadderTeamRatingCard } from "../Rating/LadderRatingCards";
import { buildNotification } from "../../helpers/notifications/buildNotification";
import LadderFamiliarity from "../ladder/LadderFamiliarity";

interface TeamDetailsModalProps {
  // Modal mode (Leagues / Tournaments / tapping a team in standings)
  showTeamDetails?: boolean;
  setShowTeamDetails?: (value: boolean) => void;
  teamStats?: TeamStats;
  // Screen mode (Ladder team home / standings) — injected by React Navigation
  route?: {
    params?: { teamId?: string; team?: TeamStats; ladder?: Ladder; ladderId?: string };
  };
}

const memberName = (member: TeamMember): string =>
  member.displayName ||
  [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
  member.username;

const StatsBlock: React.FC<{ team: TeamStats; useMatchLog?: boolean }> = ({
  team,
  useMatchLog = false,
}) => {
  const winRatio =
    team.numberOfLosses > 0
      ? team.numberOfWins / team.numberOfLosses
      : team.numberOfWins;

  const statData = [
    {
      statTitle: "Wins",
      stat: (
        <AnimateNumber
          number={team.numberOfWins}
          fontSize={25}
          testID="team-details-wins"
        />
      ),
    },
    {
      statTitle: "Losses",
      stat: (
        <AnimateNumber
          number={team.numberOfLosses}
          fontSize={25}
          testID="team-details-losses"
        />
      ),
    },
    {
      statTitle: "Win Ratio",
      stat: <Stat>{winRatio.toFixed(2)}</Stat>,
    },
    {
      statTitle: "Avg Point Difference",
      stat: (
        <AnimateNumber
          number={Number(team.averagePointDifference.toFixed(0))}
          fontSize={25}
          testID="team-details-pd"
        />
      ),
    },
    {
      statTitle: "Current Streak",
      stat: <AnimateNumber number={team.currentStreak} fontSize={25} />,
    },
    {
      statTitle: "Highest Streak",
      stat: <AnimateNumber number={team.highestWinStreak} fontSize={25} />,
    },
  ];

  return (
    <>
      <ResultLog
        resultLog={
          useMatchLog ? (team.matchResultLog ?? team.resultLog) : team.resultLog
        }
      />
      <MatchMedals
        demonWin={team.demonWin}
        winStreak3={team.winStreak3}
        winStreak5={team.winStreak5}
        winStreak7={team.winStreak7}
      />
      <TeamStat>
        {statData.map((data, index) => (
          <TableCell key={index}>
            <StatTitle>{data.statTitle}</StatTitle>
            {data.stat}
          </TableCell>
        ))}
      </TeamStat>
    </>
  );
};

const TeamDetailsModal: React.FC<TeamDetailsModalProps> = ({
  showTeamDetails,
  setShowTeamDetails,
  teamStats,
  route,
}) => {
  const isModal = showTeamDetails !== undefined;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const {
    subscribeToTeam,
    requestToJoinTeam,
    withdrawTeamJoinRequest,
    subscribeToTeamJoinRequest,
  } = useContext(LadderContext);
  const { currentUser, sendNotification } = useContext(UserContext);
  const { showBottomToast } = useContext(PopupContext);

  const teamId = route?.params?.teamId;
  const passedTeam = route?.params?.team ?? null;
  const ladder = route?.params?.ladder;
  const ratingLadderId: string | undefined = route?.params?.ladderId ?? ladder?.ladderId;
  // Subscribe to the root team doc whenever its id is resolvable (opened by
  // teamId, or a team passed from ladder standings). The root doc is
  // authoritative for status/members; the passed team keeps its
  // per-competition stats (see statsTeam below).
  const subscribeId = teamId ?? passedTeam?.teamId;

  const [fetchedTeam, setFetchedTeam] = useState<TeamStats | null>(null);
  const [loading, setLoading] = useState(!isModal && !passedTeam && !!teamId);
  const [requestSent, setRequestSent] = useState(false);

  // Live team doc so member/status changes (an accepted request/invite) show
  // in realtime rather than needing a refresh.
  useEffect(() => {
    if (isModal || !subscribeId) return;
    const unsubscribe = subscribeToTeam(subscribeId, (team) => {
      setFetchedTeam(team);
      setLoading(false);
    });
    return unsubscribe;
  }, [isModal, subscribeId, subscribeToTeam]);

  // Live "have I already requested to join" state for the request button.
  useEffect(() => {
    if (isModal || !subscribeId || !currentUser?.userId) return;
    const unsubscribe = subscribeToTeamJoinRequest(
      subscribeId,
      currentUser.userId,
      setRequestSent,
    );
    return unsubscribe;
  }, [isModal, subscribeId, currentUser?.userId, subscribeToTeamJoinRequest]);

  // ── Modal mode: the read-only stats popup (Leagues / Tournaments) ──
  if (isModal) {
    if (!teamStats) return null;
    return (
      <View>
        <Modal
          animationType="slide"
          transparent={true}
          visible={showTeamDetails}
        >
          <ModalContainer>
            <ModalContent>
              <CloseIconContainer>
                <AntDesign
                  onPress={() => setShowTeamDetails?.(false)}
                  name="close-circle"
                  size={26}
                  color="red"
                />
              </CloseIconContainer>

              <TeamDetail>
                <View>
                  <StatTitle>Team</StatTitle>
                  <PlayerName>{teamStats.team?.[0]}</PlayerName>
                  <PlayerName>{teamStats.team?.[1]}</PlayerName>
                </View>

                <RivalContainer>
                  {teamStats.rival?.rivalPlayers ? (
                    <>
                      <StatTitle>Rival</StatTitle>
                      <PlayerName>{teamStats.rival.rivalPlayers[0]}</PlayerName>
                      <PlayerName>{teamStats.rival.rivalPlayers[1]}</PlayerName>
                    </>
                  ) : null}
                </RivalContainer>
              </TeamDetail>
              <Divider />
              <StatsBlock team={teamStats} />
            </ModalContent>
          </ModalContainer>
        </Modal>
      </View>
    );
  }

  // ── Screen mode: the Ladder team home (identity + members + invite + stats) ──
  // Identity/status/members come from the live root doc; the passed ladder
  // team carries only per-competition stats and a stale status, so a team
  // shown in ladder standings (always an active team) reads active until the
  // authoritative doc loads.
  const team = fetchedTeam ?? passedTeam;
  const statsTeam = passedTeam ?? team;
  const members = team?.players ?? [];
  const isActive = fetchedTeam
    ? fetchedTeam.status === TEAM_STATUS.ACTIVE
    : !!passedTeam || team?.status === TEAM_STATUS.ACTIVE;
  const hasPartner = members.length >= 2;
  const isOwner =
    !!currentUser?.userId && currentUser.userId === team?.createdBy;

  const effectiveTeamId = teamId ?? team?.teamId;
  const handleInvite = () => {
    if (!effectiveTeamId) return;
    navigation.navigate("InvitePlayer", {
      team: true,
      teamId: effectiveTeamId,
      ladder,
    });
  };

  const sendJoinRequest = async () => {
    if (!effectiveTeamId || !currentUser?.userId || !team?.createdBy) return;
    setRequestSent(true);
    const requester: TeamMember = {
      userId: currentUser.userId,
      username: currentUser.username,
      firstName: currentUser.firstName,
      lastName: currentUser.lastName,
      displayName: formatDisplayName(currentUser),
      profileImage: currentUser.profileImage,
    };
    const ok = await requestToJoinTeam(effectiveTeamId, requester);
    if (!ok) {
      setRequestSent(false);
      showBottomToast("Couldn't send request. Please try again.", "error");
      return;
    }
    await sendNotification(
      await buildNotification({
        key: "ladderTeam.joinRequest",
        vars: { name: formatDisplayName(currentUser) },
        recipientId: team.createdBy,
        senderId: currentUser.userId,
        type: notificationTypes.ACTION.JOIN_REQUEST.TEAM,
        data: { teamId: effectiveTeamId },
      }),
    );
    showBottomToast("Request sent", "success");
  };

  const withdrawJoinRequest = () => {
    if (!effectiveTeamId || !currentUser?.userId) return;
    Alert.alert(
      "Withdraw request",
      "Are you sure you want to withdraw this request?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Withdraw",
          style: "destructive",
          onPress: async () => {
            setRequestSent(false);
            const ok = await withdrawTeamJoinRequest(
              effectiveTeamId,
              currentUser.userId,
            );
            if (ok) {
              showBottomToast("Request withdrawn", "success");
            } else {
              setRequestSent(true);
              showBottomToast("Couldn't withdraw. Please try again.", "error");
            }
          },
        },
      ],
    );
  };

  const handleRequestPress = () => {
    if (requestSent) withdrawJoinRequest();
    else sendJoinRequest();
  };

  return (
    <Screen testID="team-details-screen">
      <Header>
        <BackButton
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          testID="team-details-back"
        >
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        {isOwner && effectiveTeamId ? (
          <BackButton
            onPress={() =>
              navigation.navigate("TeamSettings", { teamId: effectiveTeamId })
            }
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            testID="team-details-menu"
          >
            <Ionicons name="ellipsis-horizontal" size={22} color="white" />
          </BackButton>
        ) : (
          <HeaderSpacer />
        )}
      </Header>

      {loading ? (
        <TeamDetailsSkeleton />
      ) : !team ? (
        <EmptyText>This team could not be found.</EmptyText>
      ) : (
        <Body
          contentContainerStyle={{ paddingBottom: 20, flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          <TeamHero>
            {team.teamProfilePic ? (
              <HeroAvatar source={{ uri: team.teamProfilePic }} />
            ) : (
              <HeroAvatarPlaceholder>
                <Ionicons name="people" size={34} color="#00A2FF" />
              </HeroAvatarPlaceholder>
            )}
            <TeamName numberOfLines={2}>
              {team.teamName?.trim() || (team.team ?? []).join(" & ")}
            </TeamName>
            {(isActive || !hasPartner) && (
              <StatusPill isActive={isActive}>
                <Ionicons
                  name={isActive ? "checkmark-circle-outline" : "time-outline"}
                  size={14}
                  color={isActive ? "#22c55e" : "#FAB234"}
                />
                <StatusPillText isActive={isActive}>
                  {isActive ? "Active team" : "No partner yet"}
                </StatusPillText>
              </StatusPill>
            )}
          </TeamHero>

          <SectionLabel>Members</SectionLabel>
          <MemberList>
            {members.map((member) => {
              const isOwner = member.userId === team.createdBy;
              return (
                <MemberRow
                  key={member.userId}
                  activeOpacity={0.85}
                  onPress={() =>
                    member.userId &&
                    navigation.navigate("UserProfile", {
                      userId: member.userId,
                    })
                  }
                  testID={`team-member-${member.userId}`}
                >
                  <MemberIcon>
                    <Ionicons name="person" size={18} color="#00A2FF" />
                  </MemberIcon>
                  <MemberNameText numberOfLines={1}>
                    {memberName(member)}
                  </MemberNameText>
                  {isOwner ? (
                    <OwnerTag>
                      <OwnerTagText>Owner</OwnerTagText>
                    </OwnerTag>
                  ) : !isActive ? (
                    <PendingTag>
                      <PendingTagText>Pending</PendingTagText>
                    </PendingTag>
                  ) : null}
                  <Ionicons name="chevron-forward" size={18} color="#4A5A6A" />
                </MemberRow>
              );
            })}

            {!hasPartner && isOwner && (
              <InviteRow
                onPress={handleInvite}
                activeOpacity={0.85}
                testID="team-details-invite"
              >
                <MemberIcon>
                  <Ionicons name="person-add" size={18} color="#00A2FF" />
                </MemberIcon>
                <MemberNameText numberOfLines={1}>
                  Invite Partner
                </MemberNameText>
                <Ionicons name="add" size={20} color="#00A2FF" />
              </InviteRow>
            )}

            {!hasPartner && !isOwner && (
              <InviteRow
                onPress={handleRequestPress}
                activeOpacity={0.85}
                testID="team-details-request"
              >
                <MemberIcon>
                  <Ionicons
                    name={requestSent ? "checkmark" : "person-add"}
                    size={18}
                    color="#00A2FF"
                  />
                </MemberIcon>
                <MemberNameText numberOfLines={1}>
                  {requestSent ? "Request sent" : "Request to Join"}
                </MemberNameText>
                <Ionicons
                  name={requestSent ? "close" : "add"}
                  size={20}
                  color="#00A2FF"
                />
              </InviteRow>
            )}
          </MemberList>

          <SectionLabel style={{ marginTop: 24 }}>Team stats</SectionLabel>
          <MedalProgress
            xp={(statsTeam ?? team).XP ?? 0}
            prevGameXp={(statsTeam ?? team).prevGameXP}
            showMedals={false}
            testID="team-details-cp"
          />
          <StatsBlock team={statsTeam ?? team} useMatchLog />
          {passedTeam && (
            <LadderFamiliarity
              meetings={passedTeam.opponentMeetings}
              noun="team"
              testID="team-details-familiarity"
            />
          )}
          {ratingLadderId && (statsTeam ?? team).teamKey ? (
            <LadderTeamRatingCard
              ladderId={ratingLadderId}
              team={{
                ...(statsTeam ?? team),
                playerIds: (statsTeam ?? team).playerIds ?? team.playerIds,
              }}
            />
          ) : null}
        </Body>
      )}
    </Screen>
  );
};

export default TeamDetailsModal;

// ── Modal-mode styles (unchanged) ──
const Divider = styled.View({
  borderBottomColor: "#262626",
  borderBottomWidth: 1,
});

const ModalContainer = styled(BlurView).attrs({
  intensity: 80,
  tint: "dark",
})({
  flex: 1,
  justifyContent: "center",
  alignItems: "center",
  backgroundColor: "rgba(2, 13, 24, 0.9)",
});

const ModalContent = styled.View({
  backgroundColor: "rgba(2, 13, 24, 0.7)",
  margin: 10,
  padding: 20,
  paddingLeft: 25,
  paddingRight: 25,
  borderRadius: 20,
});

const CloseIconContainer = styled.View({
  display: "flex",
  flexDirection: "row",
  justifyContent: "flex-end",
  padding: 5,
  marginBottom: 20,
});

const PlayerName = styled.Text({
  fontSize: 25,
  color: "white",
  fontWeight: "bold",
});

const TeamStat = styled.View({
  flexDirection: "row",
  flexWrap: "wrap",
});

const TeamDetail = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  borderBottomColor: "#262626",
  borderBottomWidth: 1,
  paddingBottom: 30,
});

const RivalContainer = styled.View({
  flexDirection: "column",
  alignItems: "flex-end",
});

const TableCell = styled.View({
  width: "50%",
  justifyContent: "center",
  alignItems: "center",
  paddingTop: 20,
  paddingBottom: 20,
  borderTopWidth: 1,
  borderColor: "#262626",
});

const StatTitle = styled.Text({
  fontSize: 14,
  color: "#aaa",
});

const Stat = styled.Text({
  fontSize: 25,
  fontWeight: "bold",
  color: "white",
});

// ── Screen-mode styles (Ladder team home) ──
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

const BackButton = styled.TouchableOpacity({
  width: 32,
  justifyContent: "center",
});

const HeaderSpacer = styled.View({
  width: 32,
});

const EmptyText = styled.Text({
  color: "#9fb8c8",
  fontSize: 14,
  textAlign: "center",
  paddingVertical: 32,
});

const TeamHero = styled.View({
  alignItems: "center",
  gap: 10,
  paddingVertical: 20,
});

const HeroAvatar = styled.Image({
  width: 104,
  height: 104,
  borderRadius: 52,
  backgroundColor: "#0a1929",
});

const HeroAvatarPlaceholder = styled.View({
  width: 104,
  height: 104,
  borderRadius: 52,
  backgroundColor: "#0a1929",
  borderWidth: 1,
  borderColor: "#1a2b3d",
  justifyContent: "center",
  alignItems: "center",
});

const TeamName = styled.Text({
  color: "#e2e8f0",
  fontSize: 22,
  fontWeight: "bold",
  textAlign: "center",
});

const StatusPill = styled.View<{ isActive: boolean }>(
  ({ isActive }: { isActive: boolean }) => ({
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: isActive
      ? "rgba(34, 197, 94, 0.12)"
      : "rgba(250, 178, 52, 0.12)",
  }),
);

const StatusPillText = styled.Text<{ isActive: boolean }>(
  ({ isActive }: { isActive: boolean }) => ({
    color: isActive ? "#22c55e" : "#FAB234",
    fontSize: 12,
    fontWeight: "600",
  }),
);

const SectionLabel = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
  fontWeight: "600",
  textTransform: "uppercase",
  letterSpacing: 0.5,
  marginTop: 8,
  marginBottom: 10,
});

const MemberList = styled.View({
  gap: 10,
});

const MemberRow = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingVertical: 14,
  paddingHorizontal: 14,
  borderRadius: 12,
  backgroundColor: "#0a1929",
  borderWidth: 1,
  borderColor: "#1a2b3d",
});

const InviteRow = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingVertical: 14,
  paddingHorizontal: 14,
  borderRadius: 12,
  backgroundColor: "#0a1f33",
  borderWidth: 1,
  borderColor: "#00A2FF",
  borderStyle: "dashed",
});

const MemberIcon = styled.View({
  width: 34,
  height: 34,
  borderRadius: 17,
  backgroundColor: "rgba(0, 162, 255, 0.1)",
  justifyContent: "center",
  alignItems: "center",
});

const MemberNameText = styled.Text({
  flex: 1,
  color: "#e2e8f0",
  fontSize: 15,
  fontWeight: "500",
});

const OwnerTag = styled.View({
  paddingHorizontal: 10,
  paddingVertical: 4,
  borderRadius: 10,
  backgroundColor: "rgba(0, 162, 255, 0.15)",
});

const OwnerTagText = styled.Text({
  color: "#00A2FF",
  fontSize: 11,
  fontWeight: "bold",
});

const PendingTag = styled.View({
  paddingHorizontal: 10,
  paddingVertical: 4,
  borderRadius: 10,
  backgroundColor: "rgba(250, 178, 52, 0.15)",
});

const PendingTagText = styled.Text({
  color: "#FAB234",
  fontSize: 11,
  fontWeight: "bold",
});
