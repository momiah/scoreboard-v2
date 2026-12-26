import React from "react";
import { TouchableOpacity, View } from "react-native";
import styled from "styled-components/native";
import { Ionicons } from "@expo/vector-icons";

import {
  PLAYER_RATING_DISCLAIMER,
  RATING_BAND_LABELS,
  SPORTSMANSHIP_NEGATIVE_TAGS,
} from "@shared";
import type { Rating } from "@shared";

import { countSportsmanshipTags } from "../../helpers/playerRatings";
import type { RatedProfile } from "../../helpers/playerRatings";

export const ratingColor = (score: number) =>
  score >= 80 ? "#00A2FF" : score >= 40 ? "#F5A623" : "#FF4D4F";

const MUTED = "#9aa7b4";

export const RatingPill = ({
  score,
  testID,
  emptyLabel = "–",
}: {
  score: number | null;
  testID?: string;
  emptyLabel?: string;
}) => {
  const color = score === null ? MUTED : ratingColor(score);
  return (
    <Pill style={{ borderColor: color }}>
      <PillText testID={testID} style={{ color }}>{score ?? emptyLabel}</PillText>
    </Pill>
  );
};

export const RatingBadge = ({
  rating,
  testID,
  emptyLabel,
}: {
  rating: Rating;
  testID?: string;
  emptyLabel?: string;
}) => (
  <Row>
    <RatingPill score={rating.overall} testID={testID} emptyLabel={emptyLabel} />
    {rating.overall !== null && rating.band ? (
      <BandText testID={testID ? `${testID}-band` : undefined} style={{ color: ratingColor(rating.overall) }}>
        {RATING_BAND_LABELS[rating.band]}
      </BandText>
    ) : null}
  </Row>
);

export const RatingScore = ({ score, testID }: { score: number | null; testID?: string }) => (
  <ScoreText testID={testID} style={{ color: score === null ? MUTED : ratingColor(score) }}>
    {score ?? "–"}
  </ScoreText>
);

const Bar = ({
  label,
  value,
  note,
  testID,
}: {
  label: string;
  value: number | null;
  note?: string;
  testID: string;
}) => (
  <View style={{ marginTop: 16 }} testID={testID}>
    <Row>
      <Muted>
        {label}
        {note ? <Muted style={{ color: "#777" }}>{`  ·  ${note}`}</Muted> : null}
      </Muted>
      <Strong testID={`${testID}-value`}>{value ?? "–"}</Strong>
    </Row>
    <Track>
      {value !== null ? (
        <Fill style={{ width: `${value}%`, backgroundColor: ratingColor(value) }} />
      ) : null}
    </Track>
  </View>
);

export const RatingCard = ({
  title,
  scope,
  rating,
  testID = "rating-card",
}: {
  title: string;
  scope?: string;
  rating: Rating;
  testID?: string;
}) => {
  const rated = rating.overall !== null;
  const sportsmanshipNote =
    rating.sportsmanship === null
      ? `${rating.sportsmanshipRatings} of ${rating.sportsmanshipRatings + rating.sportsmanshipRatingsNeeded} ratings needed`
      : `${rating.sportsmanshipRatings} ratings`;
  return (
    <Card testID={testID}>
      <Row>
        <Strong>{title}</Strong>
        <RatingBadge rating={rating} testID={`${testID}-overall`} />
      </Row>
      {scope ? <Muted style={{ marginTop: 2 }}>{scope}</Muted> : null}
      {!rated ? (
        <Muted testID={`${testID}-new`} style={{ marginTop: 6 }}>
          {`Rated after ${rating.matchesNeeded} more ladder match${rating.matchesNeeded === 1 ? "" : "es"}`}
        </Muted>
      ) : null}
      <Bar label="Reliability" value={rating.reliability} testID={`${testID}-reliability`} />
      <Bar label="Conduct" value={rating.conduct} testID={`${testID}-conduct`} />
      <Bar
        label="Sportsmanship"
        value={rating.sportsmanship}
        note={sportsmanshipNote}
        testID={`${testID}-sportsmanship`}
      />
    </Card>
  );
};

const STRIKE_LABELS: { key: keyof Rating["counts"]; label: string }[] = [
  { key: "no_show", label: "No-shows" },
  { key: "cheating", label: "Cheating" },
  { key: "abuse", label: "Abuse" },
  { key: "harassment", label: "Harassment" },
];

export const ProfileRatingSection = ({
  rating,
  profile,
  isOwnProfile,
  now = new Date(),
}: {
  rating: Rating;
  profile: RatedProfile | null | undefined;
  isOwnProfile: boolean;
  now?: Date;
}) => {
  const strikes = STRIKE_LABELS.filter((item) => rating.counts[item.key] > 0);
  const since = new Date(now);
  since.setMonth(since.getMonth() - 12);
  const flagged = isOwnProfile
    ? countSportsmanshipTags(profile, SPORTSMANSHIP_NEGATIVE_TAGS, since)
    : [];
  return (
    <View testID="profile-rating-section" style={{ marginTop: 10 }}>
      <RatingCard title="Player Rating" rating={rating} testID="profile-rating" />
      {isOwnProfile ? (
        <View testID="profile-rating-private" style={{ marginTop: 16 }}>
          <Row style={{ justifyContent: "flex-start", marginBottom: 4 }}>
            <Ionicons name="lock-closed" size={13} color="#aaa" />
            <Muted>Only visible to you</Muted>
          </Row>
          <Strong style={{ marginTop: 8, marginBottom: 4 }}>Strikes in the last 12 months</Strong>
          {strikes.length ? (
            strikes.map((item) => (
              <CountRow key={item.key} testID={`profile-strikes-${item.key}`}>
                <Muted style={{ fontSize: 14 }}>{item.label}</Muted>
                <Strong>{rating.counts[item.key]}</Strong>
              </CountRow>
            ))
          ) : (
            <Muted testID="profile-strikes-none" style={{ fontSize: 14, paddingVertical: 10 }}>
              None
            </Muted>
          )}
          {flagged.length ? (
            <>
              <Strong style={{ marginTop: 16, marginBottom: 4 }}>What opponents flagged</Strong>
              {flagged.map((item) => (
                <CountRow key={item.tag} testID={`profile-flagged-${item.tag.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
                  <Muted style={{ fontSize: 14 }}>{item.tag}</Muted>
                  <Strong testID={`profile-flagged-${item.tag.toLowerCase().replace(/[^a-z]+/g, "-")}-count`}>
                    {item.count}
                  </Strong>
                </CountRow>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
      <Muted style={{ marginTop: 12, fontSize: 11 }}>{PLAYER_RATING_DISCLAIMER}</Muted>
    </View>
  );
};

export const ProfileRatingBadge = ({
  score,
  onPress,
}: {
  score: number | null;
  onPress: () => void;
}) => (
  <TouchableOpacity
    testID="profile-rating-badge"
    onPress={onPress}
    style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
  >
    <Ionicons
      name="shield-checkmark-outline"
      size={20}
      color={score === null ? MUTED : ratingColor(score)}
    />
    <Strong style={{ fontSize: 18 }}>{score ?? "–"}</Strong>
  </TouchableOpacity>
);

const Row = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 6,
});

const Strong = styled.Text({ color: "white", fontWeight: "bold", fontSize: 14 });
const Muted = styled.Text({ color: "#aaa", fontSize: 12 });
const BandText = styled.Text({ fontSize: 12, fontWeight: "bold" });

const Pill = styled.View({
  borderWidth: 1.5,
  borderRadius: 8,
  paddingHorizontal: 6,
  paddingVertical: 1,
  minWidth: 34,
  alignItems: "center",
});

const PillText = styled.Text({ fontSize: 13, fontWeight: "bold" });

const Track = styled.View({
  height: 8,
  borderRadius: 4,
  backgroundColor: "rgba(255,255,255,0.1)",
  marginTop: 6,
});

const Fill = styled.View({ height: 8, borderRadius: 4 });

const ScoreText = styled.Text({ fontSize: 14, fontWeight: "bold" });

const CountRow = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  paddingVertical: 10,
  borderBottomWidth: 1,
  borderColor: "rgb(9, 33, 62)",
});

const Card = styled.View({
  marginTop: 12,
  marginBottom: 16,
  alignSelf: "stretch",
});
