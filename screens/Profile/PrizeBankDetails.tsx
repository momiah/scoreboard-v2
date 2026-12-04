import React, { useContext } from "react";
import { ActivityIndicator, View } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";

import { UserContext } from "../../context/UserContext";
import { usePrizeBankAccount } from "../../hooks/usePrizeBankAccount";
import type { PrizeBankStatus } from "../../hooks/usePrizeBankAccount";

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
