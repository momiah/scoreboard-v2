import React, { useCallback, useContext, useState } from "react";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NavigationProp, ParamListBase } from "@react-navigation/native";

import { LADDER_TEAM_ENTRY_STATUS } from "@shared/types";
import type { TeamStats } from "@shared/types";
import { UserContext } from "../../context/UserContext";
import { useLadderTeamEntry } from "../../hooks/useLadderTeamEntry";
import type { LadderTeamEntry } from "../../hooks/useLadderEntryPayment";
import { SkeletonWrapper } from "../Skeletons/SkeletonComponents";

const partnerName = (team: TeamStats | null, partnerId: string): string => {
  const player = (team?.players ?? []).find((entry) => entry.userId === partnerId);
  return player?.firstName || player?.username || "your partner";
};

/** Paid doubles: shown while the user's team is waiting on a partner's share, or both paid but not yet joined. */
const TeamEntryBanner: React.FC<{ ladderId: string }> = ({ ladderId }) => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { currentUser } = useContext(UserContext);
  const { loadTeamEntry } = useLadderTeamEntry();
  const [state, setState] = useState<{ entry: LadderTeamEntry; team: TeamStats | null } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadTeamEntry(ladderId).then((result) => {
        if (!active) return;
        setState(result);
        setLoaded(true);
      });
      return () => {
        active = false;
      };
    }, [ladderId, loadTeamEntry]),
  );

  if (!loaded) {
    return (
      <SkeletonSlot testID="ladder-team-entry-banner-skeleton">
        <SkeletonWrapper show height={44} width="100%" radius={12} />
      </SkeletonSlot>
    );
  }
  if (!state || state.entry.joined || state.entry.status === LADDER_TEAM_ENTRY_STATUS.UNPAID) {
    return null;
  }
  const userId = currentUser?.userId ?? "";
  const name = partnerName(state.team, state.entry.playerIds.find((id) => id !== userId) ?? "");
  const message =
    state.entry.status === LADDER_TEAM_ENTRY_STATUS.PAID
      ? "You've both paid. Tap to take your team's place."
      : state.entry.paidPlayerIds.includes(userId)
        ? `Waiting for ${name} to pay. Your team joins when they do.`
        : `${name.charAt(0).toUpperCase()}${name.slice(1)} has paid their share. Pay yours to join.`;

  return (
    <Banner
      onPress={() => navigation.navigate("LadderTeamEntry", { ladderId })}
      activeOpacity={0.85}
      testID="ladder-team-entry-banner"
    >
      <Ionicons name="time-outline" size={18} color="#FAB234" />
      <BannerText>{message}</BannerText>
      <Ionicons name="chevron-forward" size={18} color="#FAB234" />
    </Banner>
  );
};

export default TeamEntryBanner;

const Banner = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  marginHorizontal: 20,
  marginTop: 12,
  marginBottom: 10,
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: 12,
  backgroundColor: "rgba(250, 178, 52, 0.12)",
  borderWidth: 1,
  borderColor: "rgba(250, 178, 52, 0.4)",
});

const SkeletonSlot = styled.View({
  marginHorizontal: 20,
  marginTop: 12,
  marginBottom: 10,
});

const BannerText = styled.Text({
  flex: 1,
  color: "#FAB234",
  fontSize: 13,
  lineHeight: 18,
});
