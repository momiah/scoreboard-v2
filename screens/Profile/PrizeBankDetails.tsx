import React, { useCallback, useContext, useState } from "react";
import { ActivityIndicator, Image, View, Platform } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { UserContext } from "../../context/UserContext";
import { fetchPrizeCashWaiting, usePrizeBankAccount } from "../../hooks/usePrizeBankAccount";
import type { PrizeBankStatus, PrizeCashWaiting } from "../../hooks/usePrizeBankAccount";
import { formatCurrency } from "../../helpers/formatCurrency";
import { formatLadderPrizeClaimDeadline } from "@shared/helpers";
import { CourtChampLogoIcon } from "../../assets";

const waitingNote = (status: PrizeBankStatus, deadline: string | null): string => {
  if (status === "ready") return "It's on its way to your bank.";
  const claim = deadline ? ` Unclaimed prizes are forfeited after ${deadline}.` : "";
  return status === "checking"
    ? `It's sent as soon as Stripe has checked your details.${claim}`
    : deadline
      ? `Add your bank details by ${deadline} to receive it. After that it's forfeited.`
      : "Add your bank details to receive it.";
};

const WaitingPrizes: React.FC<{ items: PrizeCashWaiting[]; status: PrizeBankStatus }> = ({ items, status }) => {
  const currency = items[0].currencyType;
  const total = items.reduce((sum, item) => sum + (item.currencyType === currency ? item.cash : 0), 0);
  const deadlines = items.map((item) => item.claimDeadline).filter((ms): ms is number => typeof ms === "number");
  const deadline = deadlines.length ? formatLadderPrizeClaimDeadline(new Date(Math.min(...deadlines))) : null;
  return (
    <WaitingCard testID="prize-bank-waiting">
      <WaitingLogo source={CourtChampLogoIcon} resizeMode="contain" testID="prize-bank-waiting-logo" />
      <WaitingLabel>Prize money waiting</WaitingLabel>
      <WaitingTotal testID="prize-bank-waiting-total">{formatCurrency(total, currency)}</WaitingTotal>
      {items.map((item) => (
        <WaitingRow key={item.payoutId} testID={`prize-bank-waiting-${item.payoutId}`}>
          <WaitingLadder numberOfLines={1}>{item.ladderName}</WaitingLadder>
          <WaitingAmount>{formatCurrency(item.cash, item.currencyType)}</WaitingAmount>
        </WaitingRow>
      ))}
      <WaitingNote testID="prize-bank-waiting-note">{waitingNote(status, deadline)}</WaitingNote>
    </WaitingCard>
  );
};

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

const STATUS_COPY: Record<PrizeBankStatus, { icon: IoniconName; color: string; title: string; body: string; action: string }> = {
  none: {
    icon: "card-outline",
    color: "#9fb8c8",
    title: "No bank details yet",
    body: "Add the bank account your cash prizes are paid into. Any prize you've already won is sent as soon as it's ready.",
    action: "Add bank details",
  },
  checking: {
    icon: "time-outline",
    color: "#facc15",
    title: "Being checked",
    body: "Our payment provider, Stripe, is checking your details. Finish any steps it asks for, and your prizes are sent as soon as it's done.",
    action: "Continue with Stripe",
  },
  ready: {
    icon: "checkmark-circle-outline",
    color: "#22c55e",
    title: "Ready for prizes",
    body: "Cash prizes are paid into your bank account automatically.",
    action: "Update bank details",
  },
};

const PrizeBankDetails: React.FC = () => {
  const navigation = useNavigation();
  const { currentUser } = useContext(UserContext);
  const { status, opening, error, openBankDetails } = usePrizeBankAccount(currentUser?.userId);
  const copy = STATUS_COPY[status];
  const [waiting, setWaiting] = useState<PrizeCashWaiting[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchPrizeCashWaiting().then((items) => {
        if (active) setWaiting(items);
      });
      return () => {
        active = false;
      };
    }, [status]),
  );

  return (
    <Container>
      <Header>
        <BackButton onPress={() => navigation.goBack()} testID="prize-bank-back">
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle>Prize Bank Details</HeaderTitle>
        <View style={{ width: 24 }} />
      </Header>

      <Card testID={`prize-bank-status-${status}`}>
        <Ionicons name={copy.icon} size={40} color={copy.color} />
        <CardTitle>{copy.title}</CardTitle>
        <CardBody>{copy.body}</CardBody>
      </Card>

      {waiting.length > 0 && <WaitingPrizes items={waiting} status={status} />}

      <Note>
        Your bank details are held by Stripe, not Court Champs. Stripe may ask for
        ID to confirm who you are before it pays out.
      </Note>

      {!!error && <ErrorText testID="prize-bank-error">{error}</ErrorText>}

      <ActionButton
        testID="prize-bank-open"
        activeOpacity={0.85}
        disabled={opening}
        onPress={openBankDetails}
      >
        {opening ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <ActionButtonText>{copy.action}</ActionButtonText>
        )}
      </ActionButton>
    </Container>
  );
};

export default PrizeBankDetails;

const Container = styled.View({
  flex: 1,
  backgroundColor: "rgb(3, 16, 31)",
  padding: 20,
  paddingTop: Platform.OS === "android" ? 55 : 20,
  gap: 18,
});

const Header = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: 8,
});

const BackButton = styled.TouchableOpacity({});

const HeaderTitle = styled.Text({
  color: "#ffffff",
  fontSize: 20,
  fontWeight: "bold",
});

const Card = styled.View({
  backgroundColor: "rgba(2, 13, 24, 1)",
  borderRadius: 16,
  padding: 24,
  alignItems: "center",
  gap: 10,
});

const WaitingCard = styled.View({
  backgroundColor: "rgba(250, 178, 52, 0.08)",
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "rgba(250, 178, 52, 0.35)",
  padding: 18,
  gap: 8,
});

const WaitingLogo = styled(Image)({
  position: "absolute",
  top: 14,
  right: 14,
  width: 34,
  height: 34,
});

const WaitingLabel = styled.Text({
  color: "#FAB234",
  fontSize: 13,
  fontWeight: "600",
});

const WaitingTotal = styled.Text({
  color: "#ffffff",
  fontSize: 28,
  fontWeight: "bold",
});

const WaitingRow = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  gap: 12,
});

const WaitingLadder = styled.Text({
  flex: 1,
  color: "#c9d6e3",
  fontSize: 14,
});

const WaitingAmount = styled.Text({
  color: "#ffffff",
  fontSize: 14,
  fontWeight: "600",
});

const WaitingNote = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
  marginTop: 4,
});

const CardTitle = styled.Text({
  color: "#ffffff",
  fontSize: 18,
  fontWeight: "bold",
});

const CardBody = styled.Text({
  color: "#cccccc",
  fontSize: 14,
  textAlign: "center",
});

const Note = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
});

const ErrorText = styled.Text({
  color: "#f87171",
  fontSize: 13,
});

const ActionButton = styled.TouchableOpacity({
  paddingVertical: 16,
  borderRadius: 12,
  backgroundColor: "#00A2FF",
  alignItems: "center",
});

const ActionButtonText = styled.Text({
  color: "#ffffff",
  fontSize: 16,
  fontWeight: "bold",
});
