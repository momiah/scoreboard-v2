import React from "react";
import styled from "styled-components/native";
import { notificationTypes } from "@shared";
import { useNavigation } from "@react-navigation/native";
import Tag from "../Tag";
import { useContext } from "react";
import { UserContext } from "../../context/UserContext";
import { timeAgo } from "../../helpers/dateTimeUtils";
import { getPlayoffTieRoute } from "../../helpers/playoffTieRoute";

const NotificationRow = ({
  item,
  isRead,
  isAction,
  onPressAction,
  currentUser,
  isWelcome,
}) => {
  const navigation = useNavigation();
  const { readNotification } = useContext(UserContext);

  const responseText = item.response
    ? item.response.charAt(0).toUpperCase() + item.response.slice(1)
    : null;

  const responseIcon =
    item.response === notificationTypes.RESPONSE.ACCEPT
      ? "checkmark-circle-outline"
      : item.response === notificationTypes.RESPONSE.DECLINE
        ? "close-circle-outline"
        : null;

  const responseColor =
    item.response === notificationTypes.RESPONSE.ACCEPT
      ? "green"
      : item.response === notificationTypes.RESPONSE.DECLINE
        ? "red"
        : null;

  const NotificationTextStyle = {
    fontWeight: !isRead ? "bold" : "normal",
    opacity: isRead ? 0.8 : 1,
  };

  const Wrapper = !isRead ? UnreadTouchable : ReadNotification;

  const handlePress = () => {
    if (isAction) {
      onPressAction(item);
    } else if (isWelcome) {
      if (!isRead) {
        readNotification(item.id, currentUser?.userId);
      }
      onPressAction(item);
    } else {
      handleInformationNotification(item);
    }
  };

  const handleInformationNotification = () => {
    if (!isRead) {
      readNotification(item.id, currentUser?.userId);
    }

    const infoEntry = Object.values(notificationTypes.INFORMATION).find(
      (entry) => entry.TYPE === item.type,
    );

    if (!infoEntry) return;

    const tieRoute = getPlayoffTieRoute(item.data);
    if (infoEntry.ROUTE === "Ladder" && tieRoute) {
      navigation.navigate(tieRoute.name, tieRoute.params);
      return;
    }

    const routeParams = {
      League: {
        leagueId: item.data?.leagueId || item.data?.competitionId,
        tab: "Scoreboard",
      },
      Tournament: {
        tournamentId: item.data?.tournamentId || item.data?.competitionId,
      },
      Ladder: {
        ladderId: item.data?.ladderId,
        tab: item.data?.tab || "Schedule",
        highlightMatchId: item.data?.matchId,
      },
      UserProfile: { userId: item.data?.userId, tab: item.data?.tab },
      GameDisputeScreen: {
        disputeId: item.data?.disputeId,
        ladderId: item.data?.ladderId,
      },
      GameScreen: {
        gameId: item.data?.gameId,
        competitionId: item.data?.competitionId,
        competitionType: item.data?.competitionType,
        competitionName: item.data?.competitionName,
        gamescore: item.data?.gamescore,
        date: item.data?.date,
        team1: item.data?.team1,
        team2: item.data?.team2,
        ladderId: item.data?.ladderId,
        matchId: item.data?.matchId,
      },
    };

    navigation.navigate(infoEntry.ROUTE, routeParams[infoEntry.ROUTE] || {});
  };

  return (
    <Wrapper onPress={handlePress}>
      <NotificationTextContainer $fullWidth={!responseText}>
        <NotificationText style={NotificationTextStyle}>
          {item.message}
        </NotificationText>
        <NotificationTimestamp>{timeAgo(item.createdAt)}</NotificationTimestamp>
      </NotificationTextContainer>

      {responseText && (
        <Tag
          name={responseText}
          color="#16181B"
          iconColor={responseColor}
          iconSize={15}
          icon={responseIcon}
          iconPosition="right"
          width="25%"
          bold
        />
      )}
    </Wrapper>
  );
};

export default NotificationRow;

// ---------------- Styled Components ----------------

const ReadNotification = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingVertical: 20,
  paddingHorizontal: 20,
  borderTopWidth: 1,
  borderColor: "rgb(9, 33, 62)",
  width: "100%",
});

const UnreadTouchable = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingVertical: 20,
  paddingHorizontal: 20,
  backgroundColor: "rgba(0, 65, 134, 0.5)",
  width: "100%",
});

const NotificationTextContainer = styled.View`
  width: ${({ $fullWidth }) => ($fullWidth ? "100%" : "70%")};
`;

const NotificationText = styled.Text({
  fontSize: 12,
  color: "white",
});

const NotificationTimestamp = styled.Text({
  fontSize: 10,
  color: "#aaa",
  marginTop: 4,
});
