import { Modal, TouchableOpacity, View, ActivityIndicator } from "react-native";
import styled from "styled-components/native";
import { BlurView } from "expo-blur";
import { Dimensions } from "react-native";
import { LeagueContext } from "../../context/LeagueContext";
import { LadderContext } from "../../context/LadderContext";
import { useEffect, useState, useContext, useCallback } from "react";
import {
  competitionClosedMessage,
  getCompetitionClosedReason,
} from "../../helpers/competitionEntry";
import { getCompetitionConfig } from "@/helpers/getCompetitionConfig";
import { normalizeCompetitionData } from "@/helpers/normalizeCompetitionData";
import { notificationTypes, COLLECTION_NAMES } from "@shared";

import { AntDesign } from "@expo/vector-icons";
import { UserContext } from "../../context/UserContext";
import {
  useNavigation,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";
import { GameContext } from "../../context/GameContext";
import { ccImageEndpoint } from "@shared";
import {
  CollectionName,
  NormalizedCompetition,
  UserProfile,
} from "@shared/types";
import type { Club, TeamStats, TeamMember } from "@shared/types";
import { formatDisplayName } from "@/helpers/formatDisplayName";

import MedalDisplay from "../performance/MedalDisplay";

const screenWidth = Dimensions.get("window").width;
const iconSize = 45;

type JoinRequestModalProps = {
  visible: boolean;
  onClose: () => void;
  requestId: string;
  requestType: string;
  notificationId: string;
  senderId: string;
  isRead: boolean;
  notificationData?: Record<string, unknown> | null;
};

const JoinRequestModal = ({
  visible,
  onClose,
  requestId,
  requestType,
  notificationId,
  senderId,
  isRead,
  notificationData,
}: JoinRequestModalProps) => {
  const {
    subscribeToCompetition,
    acceptCompetitionJoinRequest,
    declineCompetitionJoinRequest,
    acceptClubJoinRequest,
    declineClubJoinRequest,
  } = useContext(LeagueContext);
  const {
    subscribeToTeam,
    subscribeToTeamJoinRequest,
    acceptTeamJoinRequest,
    declineTeamJoinRequest,
  } = useContext(LadderContext);
  const { findRankIndex } = useContext(GameContext);
  const { currentUser, getUserById, readNotification } =
    useContext(UserContext);
  const [senderDetails, setSenderDetails] = useState<UserProfile | null>(null);
  const [competition, setCompetition] = useState<NormalizedCompetition | null>(
    null,
  );
  const [clubData, setClubData] = useState<Club | null>(null);
  const [teamData, setTeamData] = useState<TeamStats | null>(null);
  const [teamRequestExists, setTeamRequestExists] = useState(true);
  const [loading, setLoading] = useState(true);
  const [joiningCompetition, setJoiningCompetition] = useState(false);

  const navigation = useNavigation<NavigationProp<ParamListBase>>();

  const isClub = requestType === notificationTypes.ACTION.JOIN_REQUEST.CLUB;
  const isTeam = requestType === notificationTypes.ACTION.JOIN_REQUEST.TEAM;
  const config = !isClub && !isTeam ? getCompetitionConfig(requestType) : null;
  const competitionType = config?.competitionType ?? "club";
  const navRoute = config?.navRoute ?? "Club";

  const navigateTo = (id: string) => {
    if (isClub) {
      navigation.navigate("Club", { clubId: id });
    } else if (config) {
      navigation.navigate(navRoute, { [config.paramKey]: id });
    }
  };

  const closedReason =
    !isClub && competition
      ? getCompetitionClosedReason({
          participantCount: competition.participants?.length ?? 0,
          maxPlayers: competition.maxPlayers,
          endDate: competition.endDate,
          fixturesGenerated: competition.fixturesGenerated,
        })
      : null;

  const userAlreadyInCompetition =
    !isClub &&
    competition?.participants?.some(
      (participant) => participant.userId === senderId,
    );

  const teamGone = isTeam && !loading && !teamData;
  const teamFull = isTeam && (teamData?.players?.length ?? 0) >= 2;

  const requestWithdrawn = isTeam
    ? teamGone || !teamRequestExists
    : isClub
      ? !clubData?.pendingRequests?.some((r) => r.userId === senderId)
      : !competition?.pendingRequests?.some((req) => req.userId === senderId) &&
        !userAlreadyInCompetition;

  const resetState = useCallback(() => {
    setCompetition(null);
    setClubData(null);
    setTeamData(null);
    setTeamRequestExists(true);
    setSenderDetails(null);
    setJoiningCompetition(false);
    setLoading(true);
  }, []);

  useEffect(() => {
    if (!visible) {
      resetState();
      return;
    }

    setLoading(true);

    getUserById(senderId).then((player: UserProfile | null) => {
      if (player) setSenderDetails(player);
    });

    if (isTeam) {
      const unsubTeam = subscribeToTeam(requestId, (team) => {
        setTeamData(team);
        setLoading(false);
      });
      const unsubRequest = subscribeToTeamJoinRequest(
        requestId,
        senderId,
        setTeamRequestExists,
      );
      return () => {
        unsubTeam();
        unsubRequest();
      };
    }

    const collectionName = isClub
      ? (COLLECTION_NAMES.clubs as CollectionName)
      : (config!.collectionName as CollectionName);

    const unsubscribe = subscribeToCompetition(
      requestId,
      collectionName,
      (data) => {
        if (!data) {
          readNotification(notificationId, currentUser?.userId);
          setLoading(false);
          return;
        }

        if (isClub) {
          setClubData({ clubId: requestId, ...data } as unknown as Club);
          setLoading(false);
        } else {
          const normalized = normalizeCompetitionData({
            rawData: data,
            competitionType: config!.competitionType,
          }) as NormalizedCompetition;
          setCompetition(normalized);
          setLoading(false);
        }
      },
      (error) => {
        console.error("Error subscribing:", error);
        setLoading(false);
      },
    );

    return unsubscribe;
  }, [visible, requestId]);

  useEffect(() => {
    if (!visible || isRead) return;
    const hasData = isTeam ? !!teamData : isClub ? !!clubData : !!competition;
    if (!hasData) return;

    if (isTeam) {
      if (teamFull || requestWithdrawn) {
        readNotification(notificationId, currentUser?.userId);
      }
    } else if (isClub) {
      if (requestWithdrawn) readNotification(notificationId, currentUser?.userId);
    } else {
      if (!!closedReason || requestWithdrawn) {
        readNotification(notificationId, currentUser?.userId);
      }
    }
  }, [
    visible,
    competition,
    clubData,
    teamData,
    isRead,
    closedReason,
    teamFull,
    requestWithdrawn,
    notificationId,
    currentUser?.userId,
  ]);

  const handleAcceptJoinRequest = async () => {
    try {
      setJoiningCompetition(true);
      if (isTeam) {
        if (!senderDetails) return;
        const requester: TeamMember = {
          userId: senderId,
          username: senderDetails?.username ?? "",
          firstName: senderDetails?.firstName,
          lastName: senderDetails?.lastName,
          displayName: senderDetails
            ? formatDisplayName(senderDetails)
            : undefined,
          profileImage: senderDetails?.profileImage,
        };
        await acceptTeamJoinRequest(requestId, requester);
        readNotification(notificationId, currentUser?.userId);
        onClose();
        return;
      }
      if (isClub) {
        await acceptClubJoinRequest({
          senderId,
          clubId: requestId,
          notificationId,
          userId: currentUser?.userId,
        });
      } else {
        await acceptCompetitionJoinRequest({
          senderId,
          competitionId: competition?.id ?? requestId,
          notificationId,
          userId: currentUser?.userId,
          collectionName: config!.collectionName as CollectionName,
        });
      }
      onClose();
    } catch (error) {
      console.error("Error accepting join request:", error);
    } finally {
      setJoiningCompetition(false);
    }
  };

  const handleLinkPress = () => {
    const id = isClub ? clubData?.clubId : competition?.id;
    if (id) {
      onClose();
      navigateTo(id);
    }
  };

  const navigateToProfile = (senderId: string) => {
    onClose();
    navigation.navigate("UserProfile", { userId: senderId });
  };

  const handleDeclineJoinRequest = async () => {
    try {
      if (isTeam) {
        await declineTeamJoinRequest(requestId, senderId);
        readNotification(notificationId, currentUser?.userId);
        onClose();
        return;
      }
      if (isClub) {
        await declineClubJoinRequest({
          senderId,
          clubId: requestId,
          notificationId,
          userId: currentUser?.userId,
        });
      } else {
        await declineCompetitionJoinRequest({
          senderId,
          competitionId: competition?.id ?? requestId,
          notificationId,
          userId: currentUser?.userId,
          collectionName: config!.collectionName as CollectionName,
        });
      }
      onClose();
    } catch (error) {
      console.error("Error declining join request:", error);
    }
  };

  const renderPlayer = useCallback(
    ({ item: player, senderId }: { item: UserProfile; senderId: string }) => {
      const playerXp = player?.profileDetail.XP;
      const rankLevel = findRankIndex(playerXp) + 1;

      return (
        <PlayerRow
          key={player.userId}
          onPress={() => navigateToProfile(senderId)}
        >
          <Avatar
            source={
              player?.profileImage
                ? { uri: player.profileImage }
                : { uri: ccImageEndpoint }
            }
          />

          <PlayerNameCell>
            <PlayerName>{player?.username}</PlayerName>
          </PlayerNameCell>
          <TableCell>
            <StatTitle>Wins</StatTitle>
            <Stat>{player?.profileDetail.numberOfWins}</Stat>
          </TableCell>
          <TableCell>
            <MedalDisplay xp={playerXp.toFixed(0)} size={iconSize} />
            <RankLevel>{rankLevel}</RankLevel>
          </TableCell>
        </PlayerRow>
      );
    },
    [findRankIndex, navigateToProfile, senderId],
  );

  return (
    <Modal transparent visible={visible} animationType="slide">
      <ModalContainer>
        <ModalContent testID="join-request-modal">
          {/* close button always present */}
          {loading ? (
            <>
              <ActivityIndicator size="large" color="#fff" />
            </>
          ) : (
            <>
              <TouchableOpacity
                onPress={onClose}
                style={{
                  alignSelf: "flex-end",
                  position: "absolute",
                  top: 10,
                  right: 10,
                  zIndex: 10,
                }}
              >
                <AntDesign name="close-circle" size={30} color="red" />
              </TouchableOpacity>

              <Title>
                {isTeam
                  ? "Team Join Request"
                  : isClub
                    ? "Club Join Request"
                    : "Join Request"}
              </Title>
              <Message>
                {isTeam ? (
                  <>
                    A user has requested to join your team{" "}
                    <LinkText
                      onPress={() => {
                        onClose();
                        navigation.navigate("TeamDetails", {
                          teamId: requestId,
                        });
                      }}
                    >
                      {teamData?.teamName?.trim() || "team"}
                    </LinkText>
                  </>
                ) : isClub ? (
                  <>
                    A user has requested to join{" "}
                    <LinkText onPress={handleLinkPress}>
                      {clubData?.clubName}
                    </LinkText>
                  </>
                ) : competition?.clubId ? (
                  <>
                    A user has requested to join{" "}
                    <LinkText onPress={handleLinkPress}>
                      {competition?.name}
                    </LinkText>
                    {notificationData?.clubName
                      ? ` in your club "${notificationData.clubName as string}"`
                      : " in your club"}
                  </>
                ) : (
                  <>
                    A user has requested to join{" "}
                    <LinkText onPress={handleLinkPress}>
                      {competition?.name}
                    </LinkText>
                  </>
                )}
              </Message>

              {senderDetails &&
                renderPlayer({
                  item: senderDetails,
                  senderId,
                })}

              {requestWithdrawn && (
                <DisabledText>
                  {isTeam
                    ? "This team join request is no longer available"
                    : isClub
                      ? "This club join request is no longer pending"
                      : `Request to join ${competitionType} has been withdrawn`}
                </DisabledText>
              )}

              {isTeam && teamFull && !requestWithdrawn && (
                <DisabledText>This team already has a partner</DisabledText>
              )}

              {closedReason && (
                <DisabledText>
                  {competitionClosedMessage(closedReason, competitionType)}
                </DisabledText>
              )}

              {!isClub && userAlreadyInCompetition && (
                <DisabledText>
                  This user is already a participant in the {competitionType}
                </DisabledText>
              )}

              <View style={{ flexDirection: "row", gap: 15, marginTop: 10 }}>
                <Button
                  style={{ backgroundColor: "red" }}
                  disabled={
                    isRead ||
                    !!closedReason ||
                    teamFull ||
                    requestWithdrawn ||
                    userAlreadyInCompetition ||
                    joiningCompetition
                  }
                  onPress={handleDeclineJoinRequest}
                  testID="join-request-decline"
                >
                  <CloseButtonText>Decline</CloseButtonText>
                </Button>
                <Button
                  onPress={handleAcceptJoinRequest}
                  testID="join-request-accept"
                  disabled={
                    isRead ||
                    !!closedReason ||
                    teamFull ||
                    requestWithdrawn ||
                    userAlreadyInCompetition ||
                    joiningCompetition
                  }
                >
                  <AcceptButtonText>Accept</AcceptButtonText>
                </Button>
              </View>
            </>
          )}
        </ModalContent>
      </ModalContainer>
    </Modal>
  );
};

const ModalContainer = styled(BlurView).attrs({
  intensity: 50,
  tint: "dark",
})({
  flex: 1,
  justifyContent: "center",
  alignItems: "center",
  backgroundColor: "rgba(2, 13, 24, 0.9)",
});
const Title = styled.Text({
  fontSize: 20,
  fontWeight: "bold",
  color: "white",
  marginBottom: 10,
  textAlign: "left",
});

const Message = styled.Text({
  fontSize: 14,
  color: "white",
  marginBottom: 8,
  //   textAlign: "center",
});

const LinkText = styled.Text({
  color: "#00A2FF",
  textDecorationLine: "underline",
  fontWeight: "bold",
});

const ModalContent = styled.View({
  backgroundColor: "rgba(2, 13, 24, 1)", // Translucent dark blue
  padding: 20,
  borderRadius: 10,
  width: screenWidth - 40,
  alignItems: "flex-start",
  minHeight: 300,
  justifyContent: "center",
});

const PlayerRow = styled.TouchableOpacity({
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  padding: 10,
  borderWidth: 1,
  borderColor: "rgb(9, 33, 62)",
  marginTop: 10,
  borderRadius: 10,
});

const Avatar = styled.Image({
  width: iconSize,
  height: iconSize,
  borderRadius: 30,
  borderWidth: 2,
  borderColor: "#00A2FF",
  marginBottom: 5,
  marginRight: 10,
});

const TableCell = styled.View({
  flex: 1,
  justifyContent: "center",
  alignItems: "center",
});

const PlayerNameCell = styled.View({
  paddingTop: 15,
  paddingBottom: 15,
  width: 110,
});

const PlayerName = styled.Text({
  fontSize: 13,
  fontWeight: "bold",
  color: "white",
});

const StatTitle = styled.Text({
  fontSize: 11,
  color: "#aaa",
});

const Stat = styled.Text({
  fontSize: 13,
  fontWeight: "bold",
  color: "white",
});

const RankLevel = styled.Text({
  fontSize: 10,
  fontWeight: "bold",
  color: "white",
});

const CloseButtonText = styled.Text({
  color: "white",
  fontWeight: "bold",
});

interface ButtonProps {
  disabled?: boolean;
}

const Button = styled.TouchableOpacity<ButtonProps>(
  ({ disabled }: ButtonProps) => ({
    backgroundColor: disabled ? "#888" : "#00A2FF",
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
    opacity: disabled ? 0.6 : 1,
  }),
);

const AcceptButtonText = styled.Text({
  color: "white",
  fontWeight: "bold",
});

const DisabledText = styled.Text({
  color: "red",
  fontSize: 12,
  marginTop: 10,
  fontWeight: "bold",
  fontStyle: "italic",
});

export default JoinRequestModal;
