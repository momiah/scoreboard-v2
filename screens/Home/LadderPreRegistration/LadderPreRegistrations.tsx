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
import LadderListFilterModal, {
  FilterChip,
  FilterChipText,
} from "../../../components/ladder/LadderListFilterModal";
import {
  EMPTY_LADDER_LIST_FILTERS,
  LADDER_LIST_STATUS_LABELS,
  countActiveLadderListFilters,
  filterLadderList,
  getLadderLocationLabel,
  type LadderListFilters,
} from "../../../helpers/ladderListFilters";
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
  const [filters, setFilters] = useState<LadderListFilters>(
    EMPTY_LADDER_LIST_FILTERS,
  );
  const [filtersVisible, setFiltersVisible] = useState(false);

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
  const tabLadders = runningLadders.filter(inTab);
  const tabPreRegistrations = preRegistrations.filter(inTab);
  const nothingOpen =
    tabLadders.length === 0 && tabPreRegistrations.length === 0;
  const visibleLadders = filterLadderList(tabLadders, filters);
  const visible = filterLadderList(tabPreRegistrations, filters);
  const nothingMatches = visibleLadders.length === 0 && visible.length === 0;
  const activeFilterCount = countActiveLadderListFilters(filters);
  const locationLabel = getLadderLocationLabel(filters);

  const countMatches = (draft: LadderListFilters) =>
    filterLadderList(tabLadders, draft).length +
    filterLadderList(tabPreRegistrations, draft).length;

  const activePills = [
    filters.status && {
      key: "status",
      label: LADDER_LIST_STATUS_LABELS[filters.status],
      clear: { status: null },
    },
    locationLabel && {
      key: "location",
      label: locationLabel,
      clear: { countryCode: null, city: null },
    },
    filters.ladderType && {
      key: "format",
      label: filters.ladderType,
      clear: { ladderType: null },
    },
    filters.genderType && {
      key: "gender",
      label: filters.genderType,
      clear: { genderType: null },
    },
  ].filter(Boolean) as {
    key: string;
    label: string;
    clear: Partial<LadderListFilters>;
  }[];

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
      <PreRegistrationHeader
        title="Ladders"
        right={
          <TouchableOpacity
            testID="ladder-filters-open"
            accessibilityLabel={
              activeFilterCount > 0
                ? `Filter ladders, ${activeFilterCount} active`
                : "Filter ladders"
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => setFiltersVisible(true)}
          >
            <Ionicons name="options-outline" size={24} color="#00A2FF" />
            {activeFilterCount > 0 ? (
              <FilterBadge>
                <FilterBadgeText>{activeFilterCount}</FilterBadgeText>
              </FilterBadge>
            ) : null}
          </TouchableOpacity>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <LineTabs
          tabs={TABS}
          activeTab={activeTab}
          onTabPress={setActiveTab}
          testIDPrefix="ladders-tab"
        />

        {activePills.length > 0 ? (
          <PillRow>
            {activePills.map((pill) => (
              <FilterChip
                key={pill.key}
                selected
                testID={`ladder-filter-pill-${pill.key}`}
                accessibilityLabel={`Remove ${pill.label} filter`}
                onPress={() =>
                  setFilters((current) => ({ ...current, ...pill.clear }))
                }
              >
                <FilterChipText selected>{pill.label}</FilterChipText>
                <Ionicons name="close" size={14} color="white" />
              </FilterChip>
            ))}
            <TouchableOpacity
              testID="ladder-filters-clear-all"
              onPress={() => setFilters(EMPTY_LADDER_LIST_FILTERS)}
            >
              <ClearAllText>Clear all</ClearAllText>
            </TouchableOpacity>
          </PillRow>
        ) : null}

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
          ) : nothingMatches ? (
            <CommunityEmpty testID="ladder-filters-empty">
              <EmptyText style={{ marginTop: 0 }}>
                No ladders match these filters.
              </EmptyText>
              <TouchableOpacity
                testID="ladder-filters-empty-clear"
                onPress={() => setFilters(EMPTY_LADDER_LIST_FILTERS)}
              >
                <ClearAllText>Clear filters</ClearAllText>
              </TouchableOpacity>
            </CommunityEmpty>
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

      <LadderListFilterModal
        visible={filtersVisible}
        onClose={() => setFiltersVisible(false)}
        filters={filters}
        onApply={(next) => {
          setFilters(next);
          setFiltersVisible(false);
        }}
        items={[...runningLadders, ...preRegistrations]}
        countMatches={countMatches}
      />
    </SafeAreaView>
  );
};

const FilterBadge = styled.View({
  position: "absolute",
  top: -6,
  right: -8,
  minWidth: 16,
  height: 16,
  borderRadius: 8,
  paddingHorizontal: 4,
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "#00A2FF",
});

const FilterBadgeText = styled.Text({
  color: "white",
  fontSize: 10,
  fontWeight: "bold",
});

const PillRow = styled.View({
  flexDirection: "row",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
  marginTop: 12,
});

const ClearAllText = styled.Text({
  color: COLORS.blue,
  fontSize: 13,
});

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
