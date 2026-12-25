import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View, Platform } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import moment from "moment";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { LADDER_ENTRY_PAYMENT_STATUS, LADDER_ENTRY_REFUND_REASON } from "@shared/types";
import type { LadderEntryRefundReason } from "@shared/types";
import { formatCurrency } from "../../helpers/formatCurrency";
import { fetchLadderPaymentHistory } from "../../hooks/useLadderEntryPayment";
import type { LadderPaymentHistoryItem } from "../../hooks/useLadderEntryPayment";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

const STATUS_STYLE: Record<string, { label: string; color: string; icon: IoniconName }> = {
  [LADDER_ENTRY_PAYMENT_STATUS.PAID]: { label: "Paid", color: "#22c55e", icon: "checkmark-circle-outline" },
  [LADDER_ENTRY_PAYMENT_STATUS.REFUNDED]: { label: "Refunded", color: "#00A2FF", icon: "arrow-undo-outline" },
  [LADDER_ENTRY_PAYMENT_STATUS.FAILED]: { label: "Failed", color: "#f87171", icon: "close-circle-outline" },
};

const REFUND_REASON_COPY: Record<LadderEntryRefundReason, string> = {
  [LADDER_ENTRY_REFUND_REASON.LADDER_CANCELLED]: "The ladder was cancelled",
  [LADDER_ENTRY_REFUND_REASON.NOT_JOINED]: "Your place wasn't taken",
  [LADDER_ENTRY_REFUND_REASON.LEFT_BEFORE_FIRST_MATCH]: "You left before your first match",
  [LADDER_ENTRY_REFUND_REASON.ENTRY_CANCELLED]: "You cancelled your team entry",
  [LADDER_ENTRY_REFUND_REASON.PARTNER_DID_NOT_PAY]: "Your partner didn't pay their share",
};

const formatWhen = (ms: number | null): string => (ms ? moment(ms).format("D MMM YYYY, HH:mm") : "");

const PaymentRow: React.FC<{ item: LadderPaymentHistoryItem }> = ({ item }) => {
  const status = STATUS_STYLE[item.status] ?? STATUS_STYLE[LADDER_ENTRY_PAYMENT_STATUS.FAILED];
  const refunded = item.status === LADDER_ENTRY_PAYMENT_STATUS.REFUNDED;
  return (
    <Row testID={`payment-history-item-${item.id}`}>
      <RowTop>
        <View style={{ flex: 1 }}>
          <LadderName numberOfLines={1}>{item.ladderName}</LadderName>
          <Meta>
            {item.doubles ? "Your share of the team entry" : "Entry fee"} · {formatWhen(item.at)}
          </Meta>
        </View>
        <Amount failed={item.status === LADDER_ENTRY_PAYMENT_STATUS.FAILED}>
          {formatCurrency(item.total, item.currencyType)}
        </Amount>
      </RowTop>
      <Breakdown>
        {formatCurrency(item.entryFee, item.currencyType)} entry + {formatCurrency(item.platformFee, item.currencyType)}{" "}
        platform fee
      </Breakdown>
      <StatusRow>
        <Ionicons name={status.icon} size={15} color={status.color} />
        <StatusText testID={`payment-history-status-${item.id}`} style={{ color: status.color }}>
          {refunded && item.refundedAmount !== null
            ? `${status.label} ${formatCurrency(item.refundedAmount, item.currencyType)}`
            : status.label}
        </StatusText>
      </StatusRow>
      {refunded && (
        <Meta>
          {item.refundReason ? `${REFUND_REASON_COPY[item.refundReason]}. ` : ""}
          {item.refundedAt ? `Refunded ${formatWhen(item.refundedAt)}.` : ""}
        </Meta>
      )}
      {item.status === LADDER_ENTRY_PAYMENT_STATUS.FAILED && <Meta>Nothing was taken from your card.</Meta>}
    </Row>
  );
};

/** Every ladder entry payment the user has made: paid, refunded and failed. */
const PaymentHistory: React.FC = () => {
  const navigation = useNavigation();
  const [items, setItems] = useState<LadderPaymentHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const loaded = await fetchLadderPaymentHistory();
    setFailed(loaded === null);
    setItems(loaded ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <Container testID="payment-history-screen">
      <Header>
        <BackButton onPress={() => navigation.goBack()} testID="payment-history-back">
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <HeaderTitle>Payment History</HeaderTitle>
        <View style={{ width: 24 }} />
      </Header>

      {items === null ? (
        <ActivityIndicator color="#00A2FF" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <PaymentRow item={item} />}
          contentContainerStyle={{ gap: 12, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#00A2FF" />}
          ListEmptyComponent={
            <Empty testID={failed ? "payment-history-error" : "payment-history-empty"}>
              {failed
                ? "Couldn't load your payments. Pull down to try again."
                : "No payments yet. Entry fees you pay for ladders show here."}
            </Empty>
          }
        />
      )}
    </Container>
  );
};

export default PaymentHistory;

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

const Row = styled.View({
  backgroundColor: "rgba(2, 13, 24, 1)",
  borderRadius: 14,
  borderWidth: 1,
  borderColor: "#1a2b3d",
  padding: 16,
  gap: 6,
});

const RowTop = styled.View({
  flexDirection: "row",
  alignItems: "flex-start",
  gap: 12,
});

const LadderName = styled.Text({
  color: "#ffffff",
  fontSize: 16,
  fontWeight: "600",
});

const Amount = styled.Text<{ failed?: boolean }>(({ failed }: { failed?: boolean }) => ({
  color: failed ? "#7f97a8" : "#ffffff",
  fontSize: 16,
  fontWeight: "bold",
  textDecorationLine: failed ? "line-through" : "none",
}));

const Meta = styled.Text({
  color: "#7f97a8",
  fontSize: 12,
});

const Breakdown = styled.Text({
  color: "#9fb8c8",
  fontSize: 12,
});

const StatusRow = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  marginTop: 2,
});

const StatusText = styled.Text({
  fontSize: 13,
  fontWeight: "600",
});

const Empty = styled.Text({
  color: "#7f97a8",
  fontSize: 14,
  textAlign: "center",
  marginTop: 40,
});
