import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";

import {
  SPORTSMANSHIP_REPORT_NUDGE_UP_TO_STARS,
  getSportsmanshipOpponents,
  getSportsmanshipRatingClosesAt,
  getSportsmanshipTagOptions,
  isSportsmanshipRatingOpen,
} from "@shared";
import type { SportsmanshipRatingSubmission, SportsmanshipTag } from "@shared";
import type { LadderMatch } from "@shared/types";

import { UserContext } from "../../../context/UserContext";
import { PopupContext } from "../../../context/PopupContext";
import MatchScoreBar from "../../../components/ladder/MatchScoreBar";
import ReportPlayerModal from "../../../components/Modals/ReportPlayerModal";
import { formatDisplayName } from "../../../helpers/formatDisplayName";
import { getLadderMatchScore } from "../../../helpers/ladderMatchProgress";
import {
  fetchLadderMatch,
  fetchUnlockedSportsmanshipRatings,
  fetchUserSportsmanshipRating,
  submitSportsmanshipRating,
} from "../../../services/sportsmanshipRatings";

type MatchFeedbackParams = { ladderId: string; matchId: string; ladderName?: string };

const STAR_LABELS = ["", "Poor", "Below par", "Okay", "Good", "Excellent"];
const BLUE = "#00A2FF";
const GOLD = "#F5C518";
const GREEN = "#2ECC71";
const RED = "#FF4D4F";
const STAR_IDLE = "rgba(0, 162, 255, 0.55)";
const PILL_SELECTED = { backgroundColor: "rgba(0,162,255,0.12)", borderColor: BLUE };
const PILL_IDLE = { backgroundColor: "transparent", borderColor: "rgb(40, 60, 90)" };

const slug = (tag: string) => tag.toLowerCase().replace(/[^a-z]+/g, "-");

const timeLeft = (closesAt: Date, now: Date): string => {
  const hours = Math.max(1, Math.ceil((closesAt.getTime() - now.getTime()) / 3_600_000));
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
};

type Profile = { userId: string; firstName?: string; lastName?: string; username?: string };

const MatchFeedback: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<Record<string, MatchFeedbackParams>, string>>();
  const { ladderId, matchId, ladderName } = route.params;
  const { currentUser, getUserById } = useContext(UserContext);
  const { showBottomToast } = useContext(PopupContext);
  const userId: string | undefined = currentUser?.userId;

  const [match, setMatch] = useState<LadderMatch | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [own, setOwn] = useState<SportsmanshipRatingSubmission | null>(null);
  const [unlocked, setUnlocked] = useState<SportsmanshipRatingSubmission[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<SportsmanshipTag[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const fetched = await fetchLadderMatch(ladderId, matchId);
      setMatch(fetched);
      if (!fetched) return;
      const [ownRating, ratings, people] = await Promise.all([
        fetchUserSportsmanshipRating({ ladderId, matchId, userId }),
        fetchUnlockedSportsmanshipRatings(ladderId, matchId),
        Promise.all((fetched.participants ?? []).map((id) => getUserById(id))),
      ]);
      setOwn(ownRating);
      setUnlocked(ratings);
      setProfiles(
        Object.fromEntries(
          (people.filter(Boolean) as Profile[]).map((person) => [person.userId, person]),
        ),
      );
    } catch (error) {
      console.error("Error loading match feedback:", error);
      showBottomToast?.("Couldn't load this match. Try again.");
    } finally {
      setLoading(false);
    }
  }, [ladderId, matchId, userId, getUserById, showBottomToast]);

  useEffect(() => {
    load();
  }, [load]);

  const now = new Date();
  const opponents = match && userId ? getSportsmanshipOpponents({ match, userId }) : null;
  const isDoubles = opponents?.targetType === "team";
  const nameOf = (id: string) => {
    const person = profiles[id];
    return person ? formatDisplayName(person) || person.username || "Player" : "Player";
  };
  const opponentName = (opponents?.opponentIds ?? []).map(nameOf).join(" & ") || "your opponent";
  const userSideIds = (match?.participants ?? []).filter(
    (id) => !(opponents?.opponentIds ?? []).includes(id),
  );
  const closesAt = match ? getSportsmanshipRatingClosesAt(match) : null;
  const open = !!match && isSportsmanshipRatingOpen({ match, now });
  const receivedRatings = (unlocked ?? []).filter((rating) =>
    (opponents?.opponentIds ?? []).includes(rating.fromUserId),
  );
  const tagOptions = getSportsmanshipTagOptions(stars);
  const mixed = tagOptions.positive.length > 0 && tagOptions.negative.length > 0;
  const score = useMemo(
    () => (match && userId ? getLadderMatchScore(match, userId) : null),
    [match, userId],
  );

  const toggleTag = (tag: SportsmanshipTag) =>
    setTags((current) =>
      current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag],
    );

  const submit = async () => {
    if (!userId || !stars) return;
    setSubmitting(true);
    try {
      const allowed = new Set<string>([...tagOptions.positive, ...tagOptions.negative]);
      await submitSportsmanshipRating({
        ladderId,
        matchId,
        userId,
        stars,
        tags: tags.filter((tag) => allowed.has(tag)),
      });
      await load();
    } catch (error) {
      console.error("Error submitting rating:", error);
      showBottomToast?.("Couldn't send your rating. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = isDoubles ? "Rate Team" : "Rate Player";

  const renderReveal = () => {
    if (receivedRatings.length) {
      return (
        <View testID="feedback-revealed">
          <Section>Their feedback for {isDoubles ? "your team" : "you"}</Section>
          {receivedRatings.map((rating) => (
            <RevealCard key={rating.fromUserId}>
              <Row>
                <StarRow value={rating.stars} size={18} />
                <Strong>{STAR_LABELS[rating.stars]}</Strong>
              </Row>
              {rating.tags?.length ? (
                <ChipWrap style={{ marginTop: 10 }}>
                  {rating.tags.map((tag) => (
                    <Chip key={tag} as={View} style={PILL_SELECTED}>
                      <ChipText style={{ color: "white" }}>{tag}</ChipText>
                    </Chip>
                  ))}
                </ChipWrap>
              ) : null}
              {isDoubles ? (
                <Muted style={{ marginTop: 10 }}>From {nameOf(rating.fromUserId)}</Muted>
              ) : null}
            </RevealCard>
          ))}
        </View>
      );
    }
    if (open && closesAt) {
      return (
        <Banner testID="feedback-locked" style={{ borderColor: GOLD }}>
          <Ionicons name="lock-closed" size={18} color={GOLD} />
          <Muted style={{ flex: 1, color: "white", fontSize: 13 }}>
            {`${opponentName}'s feedback for you unlocks when they rate you, or in ${timeLeft(closesAt, now)}.`}
          </Muted>
        </Banner>
      );
    }
    return (
      <Muted testID="feedback-none" style={{ marginTop: 16 }}>
        {`${opponentName} didn't leave feedback.`}
      </Muted>
    );
  };

  const renderBody = () => {
    if (loading) return <ActivityIndicator color={BLUE} style={{ marginTop: 40 }} />;
    if (!match || !opponents || !closesAt) {
      return (
        <Muted testID="feedback-unavailable" style={{ marginTop: 24, textAlign: "center" }}>
          {"This match can't be rated."}
        </Muted>
      );
    }
    if (own) {
      return (
        <View testID="feedback-sent">
          <Banner style={{ borderColor: GREEN }}>
            <Ionicons name="checkmark-circle" size={20} color={GREEN} />
            <Strong style={{ flex: 1 }}>Rating sent</Strong>
            <StarRow value={own.stars} size={14} />
          </Banner>
          {renderReveal()}
        </View>
      );
    }
    if (!open) {
      return (
        <View testID="feedback-closed">
          <Banner style={{ borderColor: "rgb(40, 60, 90)" }}>
            <Ionicons name="time-outline" size={18} color="#aaa" />
            <Muted style={{ flex: 1, color: "white", fontSize: 13 }}>Rating has closed for this match.</Muted>
          </Banner>
          {renderReveal()}
        </View>
      );
    }
    return (
      <>
        <Question>How was playing against {opponentName}?</Question>
        <View style={{ alignItems: "center" }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <TouchableOpacity
                key={n}
                testID={`feedback-star-${n}`}
                onPress={() => {
                  setStars(n);
                  setTags([]);
                }}
              >
                <Ionicons
                  name={n <= stars ? "star" : "star-outline"}
                  size={40}
                  color={n <= stars ? GOLD : STAR_IDLE}
                />
              </TouchableOpacity>
            ))}
          </View>
          <Muted style={{ marginTop: 8, minHeight: 16 }}>{STAR_LABELS[stars]}</Muted>
        </View>
        {tagOptions.positive.length ? (
          <TagGroup
            title={mixed ? "Went well (optional)" : "What stood out? (optional)"}
            options={tagOptions.positive}
            selected={tags}
            onToggle={toggleTag}
          />
        ) : null}
        {tagOptions.negative.length ? (
          <TagGroup
            title={mixed ? "Could be better (optional)" : "What went wrong? (optional)"}
            options={tagOptions.negative}
            selected={tags}
            onToggle={toggleTag}
          />
        ) : null}
        {stars > 0 && stars <= SPORTSMANSHIP_REPORT_NUDGE_UP_TO_STARS ? (
          <ReportRow testID="feedback-report" onPress={() => setReportVisible(true)}>
            <Ionicons name="flag-outline" size={16} color={RED} />
            <Muted style={{ flex: 1, fontSize: 13 }}>
              Cheating or abuse?{" "}
              <Muted style={{ color: RED, fontSize: 13, fontWeight: "bold" }}>Report it instead</Muted>
            </Muted>
          </ReportRow>
        ) : null}
      </>
    );
  };

  const showForm = !loading && !!match && !!opponents && open && !own;

  return (
    <Screen testID="feedback-screen">
      <Header>
        <BackButton
          testID="feedback-back"
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={24} color="white" />
        </BackButton>
        <Title numberOfLines={1}>{title}</Title>
        <HeaderSpacer />
      </Header>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>
        {match && score ? (
          <MatchScoreBar
            label="Total score"
            leftNames={userSideIds.map(nameOf)}
            rightNames={(opponents?.opponentIds ?? []).map(nameOf)}
            leftScore={score.user}
            rightScore={score.opponent}
            outcome={score.outcome}
          />
        ) : null}
        {renderBody()}
      </ScrollView>

      {showForm && closesAt ? (
        <Footer>
          <Banner style={{ borderColor: GOLD, marginTop: 0, marginBottom: 12 }}>
            <Ionicons name="lock-closed" size={18} color={GOLD} />
            <Muted style={{ flex: 1, color: "white", fontSize: 13 }}>
              {`${opponentName} won't see your rating until they rate you. Rating closes in ${timeLeft(closesAt, now)}, then both unlock.`}
            </Muted>
          </Banner>
          <Submit
            testID="feedback-submit"
            disabled={!stars || submitting}
            onPress={submit}
            style={{ opacity: stars && !submitting ? 1 : 0.4 }}
          >
            <Strong style={{ fontSize: 16 }}>Submit rating</Strong>
          </Submit>
        </Footer>
      ) : null}

      {match ? (
        <ReportPlayerModal
          visible={reportVisible}
          onClose={() => setReportVisible(false)}
          ladderId={ladderId}
          ladderName={ladderName}
          match={match}
          currentUserId={userId}
        />
      ) : null}
    </Screen>
  );
};

const TagGroup = ({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string;
  options: SportsmanshipTag[];
  selected: SportsmanshipTag[];
  onToggle: (tag: SportsmanshipTag) => void;
}) => (
  <>
    <Section>{title}</Section>
    <ChipWrap>
      {options.map((tag) => {
        const on = selected.includes(tag);
        return (
          <Chip
            key={tag}
            testID={`feedback-tag-${slug(tag)}`}
            onPress={() => onToggle(tag)}
            style={on ? PILL_SELECTED : PILL_IDLE}
          >
            <ChipText style={{ color: on ? "white" : "#ccc" }}>{tag}</ChipText>
          </Chip>
        );
      })}
    </ChipWrap>
  </>
);

const StarRow = ({ value, size }: { value: number; size: number }) => (
  <View style={{ flexDirection: "row", gap: 2 }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Ionicons key={n} name={n <= value ? "star" : "star-outline"} size={size} color={GOLD} />
    ))}
  </View>
);

const Screen = styled.View({ flex: 1, backgroundColor: "rgb(3, 16, 31)" });

const Header = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingHorizontal: 16,
  paddingTop: 20,
  paddingBottom: 12,
});

const BackButton = styled.TouchableOpacity({ width: 32, justifyContent: "center" });
const HeaderSpacer = styled.View({ width: 32 });

const Row = styled.View({ flexDirection: "row", alignItems: "center", gap: 8 });
const Title = styled.Text({ flex: 1, textAlign: "center", color: "white", fontSize: 18, fontWeight: "bold" });
const Strong = styled.Text({ color: "white", fontWeight: "bold", fontSize: 14 });
const Muted = styled.Text({ color: "#aaa", fontSize: 12 });

const Question = styled.Text({
  color: "white",
  fontSize: 18,
  fontWeight: "bold",
  textAlign: "center",
  marginTop: 28,
  marginBottom: 18,
});

const Section = styled.Text({
  color: "white",
  fontWeight: "bold",
  fontSize: 14,
  marginTop: 24,
  marginBottom: 10,
});

const Banner = styled.View({
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  borderWidth: 1,
  borderRadius: 10,
  padding: 12,
  marginTop: 16,
});

const ChipWrap = styled.View({ flexDirection: "row", flexWrap: "wrap", gap: 8 });

const Chip = styled.TouchableOpacity({
  borderWidth: 1,
  borderRadius: 20,
  paddingHorizontal: 12,
  paddingVertical: 6,
});

const ChipText = styled.Text({ fontSize: 13, fontWeight: "600" });

const ReportRow = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  marginTop: 18,
});

const Submit = styled.TouchableOpacity({
  backgroundColor: BLUE,
  borderRadius: 12,
  paddingVertical: 14,
  alignItems: "center",
});

const RevealCard = styled.View({
  borderWidth: 1,
  borderColor: "rgb(9, 33, 62)",
  borderRadius: 12,
  padding: 14,
  marginBottom: 10,
});

const Footer = styled.View({
  paddingHorizontal: 20,
  paddingTop: 12,
  paddingBottom: 16,
  borderTopWidth: 1,
  borderColor: "rgb(9, 33, 62)",
});

export default MatchFeedback;
