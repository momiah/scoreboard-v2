import React, { useCallback, useContext, useEffect, useState } from "react";
import { ActivityIndicator, Alert } from "react-native";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";
import {
  StackActions,
  useFocusEffect,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import type {
  NavigationProp,
  ParamListBase,
  RouteProp,
} from "@react-navigation/native";

import { LADDER_TEAM_ENTRY_STATUS } from "@shared/types";
import type { Ladder, TeamStats } from "@shared/types";
import { UserContext } from "../../../context/UserContext";
import { LadderContext } from "../../../context/LadderContext";
import { PopupContext } from "../../../context/PopupContext";
import { formatCurrency } from "../../../helpers/formatCurrency";
import { formatDate } from "../../../helpers/dateTimeUtils";
import { useLadderTeamEntry } from "../../../hooks/useLadderTeamEntry";
import { useSingleFlight } from "../../../hooks/useSingleFlight";
import type { LadderTeamShareOutcome } from "../../../hooks/useLadderTeamEntry";
import type { LadderTeamEntry as TeamEntry } from "../../../hooks/useLadderEntryPayment";
import { TEAM_JOIN_FAILURE_MESSAGES } from "../../../helpers/teamJoinFailureMessages";

type Params = { ladderId: string };

const formatTime = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const playerName = (team: TeamStats | null, userId: string): string => {
  const player = (team?.players ?? []).find((entry) => entry.userId === userId);
  return player?.firstName || player?.username || "Your partner";
};

/**
 * A paid doubles team entry: who has paid their share, and what the user can
 * do next (pay, decline, remind, cancel, or join once both have paid).
 */
const LadderTeamEntry: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { ladderId } = useRoute<RouteProp<Record<string, Params>, string>>().params;
  const { currentUser } = useContext(UserContext);
  const { fetchLadderById } = useContext(LadderContext);
  const { showBottomToast } = useContext(PopupContext);
  const {
    loadTeamEntry,
    payShareAndJoin,
    joinIfBothPaid,
    withdrawLadderTeamEntry,
    remindLadderTeamPartner,
  } = useLadderTeamEntry();

  const [ladder, setLadder] = useState<Ladder | null>(null);
  const [entry, setEntry] = useState<TeamEntry | null>(null);
  const [team, setTeam] = useState<TeamStats | null>(null);
  const [loading, setLoading] = useState(true);
  const { busy, run } = useSingleFlight();
  const [reminding, setReminding] = useState(false);
  const [remindAvailableAt, setRemindAvailableAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [loadedLadder, loaded] = await Promise.all([
      fetchLadderById(ladderId),
      loadTeamEntry(ladderId),
    ]);
    setLadder(loadedLadder);
    setEntry(loaded?.entry ?? null);
    setRemindAvailableAt(loaded?.entry.remindAvailableAt ?? null);
    setTeam(loaded?.team ?? null);
    setLoading(false);
  }, [fetchLadderById, ladderId, loadTeamEntry]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    if (remindAvailableAt === null) return undefined;
    const timer = setTimeout(() => setRemindAvailableAt(null), Math.max(0, remindAvailableAt - Date.now()));
    return () => clearTimeout(timer);
  }, [remindAvailableAt]);

  const userId = currentUser?.userId ?? "";
  const partnerId = entry?.playerIds.find((id) => id !== userId) ?? "";
  const partnerName = playerName(team, partnerId);
  const userPaid = !!entry?.paidPlayerIds.includes(userId);
  const awaiting = entry?.status === LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER;
  const currencyType = entry?.currencyType ?? ladder?.currencyType ?? "GBP";
  const closesOn = ladder?.registrationClosesAt
    ? formatDate(ladder.registrationClosesAt as never, undefined, "D MMM")
    : "";

  const openLadder = () =>
    navigation.dispatch(
      StackActions.replace("Ladder", { ladderId, tab: "Matchmaking" }),
    );

  const handleOutcome = async (outcome: LadderTeamShareOutcome) => {
    switch (outcome.status) {
      case "joined":
        showBottomToast("Your team joined the ladder", "success");
        openLadder();
        return;
      case "joinFailed":
        showBottomToast(
          `${TEAM_JOIN_FAILURE_MESSAGES[outcome.reason ?? ""] ?? "Couldn't join the ladder."}${
            outcome.refunded ? " You've both been refunded." : ""
          }`,
          "error",
        );
        break;
      case "failed":
        showBottomToast(outcome.message, "error");
        break;
      default:
        break;
    }
    await load();
  };

  const handlePay = () =>
    run(async () => {
      if (!team) return;
      await handleOutcome(await payShareAndJoin(ladderId, team));
    });

  const handleJoin = () =>
    run(async () => {
      if (!team) return;
      await handleOutcome(await joinIfBothPaid(ladderId, team));
    });

  const handleRemind = () =>
    run(async () => {
      if (!entry) return;
      setReminding(true);
      try {
        const result = await remindLadderTeamPartner({ ladderId, teamKey: entry.teamKey });
        if (result?.remindAvailableAt) setRemindAvailableAt(result.remindAvailableAt);
        if (result?.reminded) {
          showBottomToast(`Reminder sent to ${partnerName}`, "success");
        } else if (!result) {
          showBottomToast("Couldn't send the reminder. Please try again.", "error");
        }
      } finally {
        setReminding(false);
      }
    });

  const withdraw = (title: string, message: string, confirmLabel: string, done: string) =>
    Alert.alert(title, message, [
      { text: "Keep entry", style: "cancel" },
      {
        text: confirmLabel,
        style: "destructive",
        onPress: () =>
          run(async () => {
            if (!entry) return;
            const withdrawn = await withdrawLadderTeamEntry({ ladderId, teamKey: entry.teamKey });
            showBottomToast(withdrawn ? done : "Couldn't do that. Please try again.", withdrawn ? "success" : "error");
            await load();
          }),
      },
    ]);

  const handleCancel = () =>
    withdraw(
      "Cancel team entry?",
      `You'll get your ${formatCurrency(entry?.shares[userId] ?? 0, currencyType)} back in full.`,
      "Cancel and refund",
      "Entry cancelled. Your refund is on its way.",
    );

  const handleDecline = () =>
    withdraw(
      "Decline team entry?",
      `${partnerName} will get their share back in full.`,
      "Decline",
      `Declined. ${partnerName} has been refunded.`,
    );

  const renderPlayer = (playerId: string) => {
    const paid = !!entry?.paidPlayerIds.includes(playerId);
    const isUser = playerId === userId;
    return (
      <PlayerRow key={playerId} testID={`team-entry-player-${isUser ? "user" : "partner"}`}>
        <Avatar paid={paid}>
          <Ionicons name={paid ? "checkmark" : "person"} size={16} color={paid ? "#22c55e" : "#7f97a8"} />
        </Avatar>
        <PlayerName numberOfLines={1}>{isUser ? "You" : playerName(team, playerId)}</PlayerName>
        <PlayerStatus paid={paid} testID={`team-entry-status-${isUser ? "user" : "partner"}`}>
          {paid
            ? "Paid"
            : isUser
              ? `${formatCurrency(entry?.shares[playerId] ?? 0, currencyType)} due`
              : "Waiting"}
        </PlayerStatus>
      </PlayerRow>
    );
  };

  const renderBody = () => {
    if (!entry) {
      return (
        <Note testID="team-entry-none">
          Nobody has paid for a team on this ladder yet.
        </Note>
      );
    }
    if (entry.joined) {
      return <Note testID="team-entry-joined">Your team is on the ladder.</Note>;
    }
    if (entry.status === LADDER_TEAM_ENTRY_STATUS.PAID) {
      return (
        <Note testID="team-entry-both-paid">
          You&apos;ve both paid. Join the ladder to take your place.
        </Note>
      );
    }
    return (
      <Note testID="team-entry-waiting-note">
        {userPaid
          ? `Your team isn't on the ladder until ${partnerName} pays. If the ladder fills or registration closes first, you get your money back in full.`
          : `${partnerName} has paid their share. Pay yours${closesOn ? ` before registration closes on ${closesOn}` : ""} to join together.`}
      </Note>
    );
  };

  const renderActions = () => {
    if (!entry) return null;
    if (entry.joined) {
      return (
        <PrimaryButton onPress={openLadder} testID="team-entry-open-ladder">
          <PrimaryText>View ladder</PrimaryText>
        </PrimaryButton>
      );
    }
    if (entry.status === LADDER_TEAM_ENTRY_STATUS.PAID) {
      return (
        <PrimaryButton onPress={handleJoin} disabled={busy} dimmed={busy} testID="team-entry-join">
          <PrimaryText>{busy ? "Joining…" : "Join ladder"}</PrimaryText>
        </PrimaryButton>
      );
    }
    if (!awaiting) return null;
    return userPaid ? (
      <>
        <SecondaryButton
          onPress={handleRemind}
          disabled={busy || remindAvailableAt !== null}
          dimmed={busy || remindAvailableAt !== null}
          testID="team-entry-remind"
        >
          {reminding ? (
            <ActivityIndicator size="small" color="#e2e8f0" />
          ) : (
            <Ionicons
              name={remindAvailableAt !== null ? "checkmark" : "notifications-outline"}
              size={16}
              color="#e2e8f0"
            />
          )}
          <SecondaryText>
            {reminding ? "Sending reminder…" : remindAvailableAt !== null ? "Reminder sent" : "Remind partner"}
          </SecondaryText>
        </SecondaryButton>
        {remindAvailableAt !== null && (
          <RemindHint testID="team-entry-remind-next">
            You can remind {partnerName} again at {formatTime(remindAvailableAt)}.
          </RemindHint>
        )}
        <SecondaryButton onPress={handleCancel} disabled={busy} dimmed={busy} testID="team-entry-cancel">
          <DangerText>Cancel and refund</DangerText>
        </SecondaryButton>
      </>
    ) : (
      <>
        <PrimaryButton onPress={handlePay} disabled={busy} dimmed={busy} testID="team-entry-pay">
          <PrimaryText>
            {busy ? "Paying…" : `Pay ${formatCurrency(entry.shares[userId] ?? 0, currencyType)}`}
          </PrimaryText>
        </PrimaryButton>
        <SecondaryButton onPress={handleDecline} disabled={busy} dimmed={busy} testID="team-entry-decline">
          <DangerText>Decline</DangerText>
        </SecondaryButton>
      </>
    );
  };

  return (
    <Screen testID="team-entry-screen">
      <Header>
        <BackButton
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          testID="team-entry-back"
        >
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle numberOfLines={1}>Team Entry</HeaderTitle>
        <HeaderSpacer />
      </Header>

      {loading ? (
        <ActivityIndicator color="#00A2FF" style={{ marginTop: 40 }} />
      ) : (
        <>
          <Body>
            <LadderName numberOfLines={1}>{ladder?.name}</LadderName>
            {team?.teamName ? <TeamName numberOfLines={1}>{team.teamName}</TeamName> : null}
            {entry && <Players>{entry.playerIds.map(renderPlayer)}</Players>}
            {renderBody()}
          </Body>
          <Footer>{renderActions()}</Footer>
        </>
      )}
    </Screen>
  );
};

export default LadderTeamEntry;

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

const Body = styled.View({
  flex: 1,
});

const LadderName = styled.Text({
  color: "#e2e8f0",
  fontSize: 20,
  fontWeight: "bold",
  marginTop: 8,
});

const TeamName = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
  marginTop: 4,
});

const Players = styled.View({
  marginTop: 20,
  gap: 10,
});

const PlayerRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: 12,
  backgroundColor: "#0a1929",
  borderWidth: 1,
  borderColor: "#1a2b3d",
});

const Avatar = styled.View<{ paid: boolean }>(({ paid }: { paid: boolean }) => ({
  width: 30,
  height: 30,
  borderRadius: 15,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: paid ? "rgba(34, 197, 94, 0.15)" : "rgba(127, 151, 168, 0.15)",
}));

const PlayerName = styled.Text({
  flex: 1,
  color: "#e2e8f0",
  fontSize: 15,
  fontWeight: "600",
});

const PlayerStatus = styled.Text<{ paid: boolean }>(({ paid }: { paid: boolean }) => ({
  color: paid ? "#22c55e" : "#FAB234",
  fontSize: 13,
  fontWeight: "600",
}));

const Note = styled.Text({
  color: "#9fb8c8",
  fontSize: 13,
  lineHeight: 19,
  marginTop: 16,
});

const Footer = styled.View({
  paddingTop: 12,
  paddingBottom: 28,
  gap: 10,
});

const PrimaryButton = styled.TouchableOpacity<{ dimmed?: boolean }>(
  ({ dimmed }: { dimmed?: boolean }) => ({
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: "#00A2FF",
    alignItems: "center",
    opacity: dimmed ? 0.45 : 1,
  }),
);

const PrimaryText = styled.Text({
  color: "#ffffff",
  fontSize: 16,
  fontWeight: "bold",
});

const SecondaryButton = styled.TouchableOpacity<{ dimmed?: boolean }>(
  ({ dimmed }: { dimmed?: boolean }) => ({
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1a2b3d",
    opacity: dimmed ? 0.45 : 1,
  }),
);

const RemindHint = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
  textAlign: "center",
  marginTop: -4,
});

const SecondaryText = styled.Text({
  color: "#e2e8f0",
  fontSize: 15,
  fontWeight: "600",
});

const DangerText = styled.Text({
  color: "#f87171",
  fontSize: 15,
  fontWeight: "600",
});
