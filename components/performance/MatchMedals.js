import gameMedals from "../../rankingMedals";
import styled from "styled-components/native";
import React, { useMemo } from "react";
import { Dimensions } from "react-native";
import { formatNumber } from "../../helpers/formatNumber";
import { useImageLoader } from "../../utils/imageLoader";
import { CircleSkeleton, TextSkeleton } from "../Skeletons/SkeletonComponents";

const { width: screenWidth } = Dimensions.get("window");
const medalSize = screenWidth <= 405 ? 50 : 60;

const MatchMedals = ({
  demonWin = 0,
  winStreak3 = 0,
  winStreak5 = 0,
  winStreak7 = 0,
  longDistanceWin = 0,
  bountyWin = 0,
  showLadderBonusMedals = false,
}) => {
  // Memoize medal data
  const medalsData = useMemo(
    () => [
      {
        medal: gameMedals.demon_win,
        title: "Assassin",
        stat: demonWin,
        key: "demon_win",
      },
      {
        medal: gameMedals.win_streak_3,
        title: "3 Win Streak",
        stat: winStreak3,
        key: "win_streak_3",
      },
      {
        medal: gameMedals.win_streak_5,
        title: "5 Win Streak",
        stat: winStreak5,
        key: "win_streak_5",
      },
      {
        medal: gameMedals.win_streak_7,
        title: "7 Win Streak",
        stat: winStreak7,
        key: "win_streak_7",
      },
    ],
    [demonWin, winStreak3, winStreak5, winStreak7],
  );

  const ladderBonusMedals = useMemo(
    () => [
      {
        medal: gameMedals.long_distance,
        title: "Long Distance",
        stat: longDistanceWin,
        key: "long_distance",
      },
      {
        medal: gameMedals.bounty,
        title: "Bounty",
        stat: bountyWin,
        key: "bounty",
      },
    ],
    [longDistanceWin, bountyWin],
  );

  // Individual medal component
  const MedalItem = React.memo(({ medal, title, stat, medalKey }) => {
    const { imageLoaded, handleImageLoad, handleImageError } = useImageLoader();

    return (
      <MedalContainer>
        <MedalImageContainer>
          <CircleSkeleton show={!imageLoaded} size={medalSize}>
            <Medal
              source={medal}
              onLoad={handleImageLoad}
              onError={handleImageError}
              style={{ opacity: imageLoaded ? 1 : 0 }}
            />
          </CircleSkeleton>
        </MedalImageContainer>

        <TextSkeleton show={!imageLoaded} height={12} width={60}>
          <MedalTitle style={{ opacity: imageLoaded ? 1 : 0 }}>
            {title}
          </MedalTitle>
        </TextSkeleton>

        <TextSkeleton show={!imageLoaded} height={16} width={40}>
          <MedalStat style={{ opacity: imageLoaded ? 1 : 0 }}>
            {formatNumber(stat)}
          </MedalStat>
        </TextSkeleton>
      </MedalContainer>
    );
  });

  const renderMedal = (medal) => (
    <MedalItem
      key={medal.key}
      medal={medal.medal}
      title={medal.title}
      stat={medal.stat}
      medalKey={medal.key}
    />
  );

  if (!showLadderBonusMedals) {
    return <Container>{medalsData.map(renderMedal)}</Container>;
  }

  const [assassin, ...winStreaks] = medalsData;
  return (
    <>
      <Container testID="win-streak-medals">
        {winStreaks.map(renderMedal)}
      </Container>
      <Container testID="ladder-bonus-medals" style={{ paddingTop: 0 }}>
        {[assassin, ...ladderBonusMedals].map(renderMedal)}
      </Container>
    </>
  );
};

const Container = styled.View({
  flexDirection: "row",
  justifyContent: "space-between",
  width: "100%",
  paddingVertical: 20,
});

const MedalImageContainer = styled.View({
  width: medalSize,
  height: medalSize,
  justifyContent: "center",
  alignItems: "center",
  marginBottom: 10,
});

const Medal = styled.Image({
  width: medalSize,
  height: medalSize,
  resizeMode: "contain",
});

const MedalContainer = styled.View({
  flexDirection: "column",
  alignItems: "center",
  flex: 1,
  gap: 5,
});

const MedalTitle = styled.Text({
  color: "#aaa",
  fontSize: 10,
  textAlign: "center",
  marginBottom: 5,
});

const MedalStat = styled.Text({
  color: "white",
  fontWeight: "bold",
  textAlign: "center",
});

export default React.memo(MatchMedals, (prevProps, nextProps) => {
  return (
    prevProps.demonWin === nextProps.demonWin &&
    prevProps.winStreak3 === nextProps.winStreak3 &&
    prevProps.winStreak5 === nextProps.winStreak5 &&
    prevProps.winStreak7 === nextProps.winStreak7 &&
    prevProps.longDistanceWin === nextProps.longDistanceWin &&
    prevProps.bountyWin === nextProps.bountyWin &&
    prevProps.showLadderBonusMedals === nextProps.showLadderBonusMedals
  );
});
