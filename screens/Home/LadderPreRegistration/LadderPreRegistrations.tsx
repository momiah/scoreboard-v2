import React, { useContext, useEffect, useState } from "react";
import { ScrollView, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { socialMediaPlatforms, ICON_MAP } from "@shared";
import SafeAreaView from "../../../components/SafeAreaView";
import {
  useNavigation,
  NavigationProp,
  ParamListBase,
} from "@react-navigation/native";
import styled from "styled-components/native";
import { LADDER_STATUS, PAID_LADDER_AGE_DISCLAIMER } from "@shared";
import type { Ladder, LadderPreRegistration, UserProfile } from "@shared/types";
import { LadderContext } from "../../../context/LadderContext";
import { UserContext } from "../../../context/UserContext";
import LineTabs from "../../../components/LineTabs";
import LadderTicket, {
  LadderTicketSkeleton,
} from "../../../components/ladder/LadderTicket";
import PreRegistrationHeader from "../../../components/LadderPreRegistration/PreRegistrationHeader";
import { useLadderPreRegistrations } from "../../../hooks/useLadderPreRegistrations";
import { handleSocialPress } from "../../../helpers/handleSocialPress";
import {
  LADDER_PRE_REGISTRATION_COLORS as COLORS,
  getPlatformFeeFootnote,
  isCashLadder,
} from "../../../helpers/ladderPreRegistrationDisplay";

type LadderTab = "cash" | "community";

const RUNNING_STATUSES: string[] = [
  LADDER_STATUS.REGISTRATION_OPEN,
  LADDER_STATUS.REGISTRATION_CLOSED,
  LADDER_STATUS.PLAYOFFS,
];

const TABS: { key: LadderTab; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "community", label: "Community" },
];

const LadderPreRegistrations: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { loading, preRegistrations, registeredIds } =
    useLadderPreRegistrations();
  const {
    upcomingLadders,
    upcomingLaddersLoading,
    fetchUpcomingLadders,
    checkLadderMembership,
  } = useContext(LadderContext);
  const { currentUser } = useContext(UserContext) as {
    currentUser: UserProfile | null;
  };
  const userId = currentUser?.userId;
  const [activeTab, setActiveTab] = useState<LadderTab>("cash");
  const [joinedIds, setJoinedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchUpcomingLadders();
  }, [fetchUpcomingLadders]);

  const runningLadders = upcomingLadders.filter((ladder) =>
    RUNNING_STATUSES.includes(ladder.status),
  );
  const runningLadderIds = runningLadders
    .map((ladder) => ladder.ladderId)
    .join(",");

  useEffect(() => {
    if (!userId || !runningLadderIds) {
      setJoinedIds(new Set());
      return;
    }
    let cancelled = false;
    const ids = runningLadderIds.split(",");
    Promise.all(ids.map((id) => checkLadderMembership(id, userId))).then(
      (joined) => {
        if (!cancelled) setJoinedIds(new Set(ids.filter((_, i) => joined[i])));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, runningLadderIds, checkLadderMembership]);

  const inTab = (ladder: { entryFee: number; currencyType?: string }) =>
    activeTab === "cash" ? isCashLadder(ladder) : !isCashLadder(ladder);
  const visibleLadders = runningLadders.filter(inTab);
  const visible = preRegistrations.filter(inTab);
  const nothingOpen = visibleLadders.length === 0 && visible.length === 0;

  const renderLiveLadder = (ladder: Ladder) => {
    const joined = joinedIds.has(ladder.ladderId);
    return (
      <LadderTicket
        key={ladder.ladderId}
        testID={`ladder-option-${ladder.ladderId}`}
        ladder={ladder}
        actionLabel={
          joined
            ? "You're in"
            : ladder.status === LADDER_STATUS.REGISTRATION_OPEN
              ? "Join"
              : "View"
        }
        actionDone={joined}
        onPress={() =>
          navigation.navigate("Ladder", { ladderId: ladder.ladderId })
        }
      />
    );
  };

  const renderLadder = (preRegistration: LadderPreRegistration) => {
    const registered = registeredIds.has(preRegistration.preRegistrationId);
    return (
      <LadderTicket
        key={preRegistration.preRegistrationId}
        testID={`ladder-pre-registration-option-${preRegistration.preRegistrationId}`}
        ladder={preRegistration}
        actionLabel={registered ? "You're in" : "Pre-register"}
        actionDone={registered}
        onPress={() =>
          navigation.navigate("LadderPreRegistrationSignup", {
            preRegistrationId: preRegistration.preRegistrationId,
          })
        }
      />
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.screen }}>
      <PreRegistrationHeader title="Ladders" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <LineTabs
          tabs={TABS}
          activeTab={activeTab}
          onTabPress={setActiveTab}
          testIDPrefix="ladders-tab"
        />

        <TabContent>
          {loading ||
          (upcomingLaddersLoading && upcomingLadders.length === 0) ? (
            <>
              <LadderTicketSkeleton />
              <LadderTicketSkeleton />
            </>
          ) : nothingOpen && activeTab === "community" ? (
            <CommunityEmpty testID="ladder-pre-registration-community-empty">
              <EmptyText style={{ marginTop: 0 }}>
                There are no free Community Ladders yet. Follow us to be updated
                on launches 🚀
              </EmptyText>
              <FollowIcons>
                {socialMediaPlatforms.map((platform) => (
                  <TouchableOpacity
                    key={platform}
                    onPress={() => handleSocialPress(platform)}
                    hitSlop={8}
                    testID={`ladder-pre-registration-follow-${platform.toLowerCase()}`}
                    accessibilityRole="link"
                    accessibilityLabel={`Follow Court Champs on ${platform}`}
                  >
                    <Ionicons
                      name={ICON_MAP[platform as keyof typeof ICON_MAP]}
                      size={28}
                      color="#00A2FF"
                    />
                  </TouchableOpacity>
                ))}
              </FollowIcons>
            </CommunityEmpty>
          ) : nothingOpen ? (
            <EmptyText>
              No {activeTab === "cash" ? "Cash" : "Community"} Ladders right
              now. Check back soon.
            </EmptyText>
          ) : (
            <>
              {visibleLadders.map(renderLiveLadder)}
              {visible.map(renderLadder)}
            </>
          )}
        </TabContent>

        {activeTab === "cash" && (visibleLadders[0] ?? visible[0]) ? (
          <Footnote>
            {`${PAID_LADDER_AGE_DISCLAIMER} ${getPlatformFeeFootnote(visibleLadders[0] ?? visible[0])}`}
          </Footnote>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const TabContent = styled.View({
  marginTop: 12,
});

const EmptyText = styled.Text({
  color: COLORS.muted,
  fontSize: 13,
  textAlign: "center",
  marginTop: 24,
});

const CommunityEmpty = styled.View({
  alignItems: "center",
  marginTop: 24,
  gap: 16,
});

const FollowIcons = styled.View({
  flexDirection: "row",
  justifyContent: "center",
  gap: 24,
});

const Footnote = styled.Text({
  color: COLORS.muted,
  fontSize: 11,
  marginTop: 8,
});

export default LadderPreRegistrations;
