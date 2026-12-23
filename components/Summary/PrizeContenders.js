import React, { useState, useEffect } from "react";
import styled from "styled-components/native";
import { getPlacementImages } from "../../helpers/placementImages";
import { formatDisplayName } from "../../helpers/formatDisplayName";
import { useImageLoader } from "../../utils/imageLoader";
import { useNavigation } from "@react-navigation/native";

import { CircleSkeleton, TextSkeleton } from "../Skeletons/SkeletonComponents";
import { COMPETITION_TYPES } from "@shared";
import { formatLadderFinishPlace, ordinalPlace } from "@shared/helpers";
import { formatCurrency } from "../../helpers/formatCurrency";

const PrizeContenders = ({
  item: player,
  index,
  isDataLoading = false,
  distribution = [],
  prizePool,
  hasPrizesDistributed,
  competitionType,
  cashPool,
  currencyType,
  placePrizes = /** @type {{ cash: number; cp: number }[]} */ ([]),
}) => {
  const { imageLoaded, handleImageLoad, handleImageError } = useImageLoader();
  const [showSkeleton, setShowSkeleton] = useState(true);
  const navigation = useNavigation();

  const displayName = formatDisplayName(player);
  const prizesType = getPlacementImages(competitionType);
  const prizeSource = prizesType[index] || prizesType[0];

  const placePrize = placePrizes[index];
  const prizeXP = placePrize
    ? placePrize.cp
    : distribution[index] != null && prizePool
      ? Math.floor(prizePool * distribution[index])
      : 0;
  const prizeCash =
    cashPool == null
      ? null
      : placePrize
        ? placePrize.cash
        : distribution[index] != null
          ? Math.floor(cashPool * distribution[index])
          : null;

  const showsCash = hasPrizesDistributed && prizeCash != null;

  useEffect(() => {
    if (!isDataLoading && imageLoaded) {
      const timer = setTimeout(() => setShowSkeleton(false), 100);
      return () => clearTimeout(timer);
    } else {
      setShowSkeleton(true);
    }
  }, [isDataLoading, imageLoaded]);

  return (
    <TableRow
      key={player.userId}
      onPress={() => {
        navigation.navigate("UserProfile", {
          userId: player.userId,
        });
      }}
    >
      <TableCell fixedWidth={showsCash ? 36 : undefined}>
        <TextSkeleton show={showSkeleton} height={16} width={25}>
          {imageLoaded && !showSkeleton ? (
            <Rank>
              {competitionType === COMPETITION_TYPES.LADDER
                ? formatLadderFinishPlace(index + 1)
                : ordinalPlace(index + 1)}
            </Rank>
          ) : null}
        </TextSkeleton>
      </TableCell>

      <PlayerNameCell fill={showsCash}>
        <TextSkeleton show={showSkeleton} height={16} width={80}>
          {imageLoaded && !showSkeleton ? (
            <PlayerName numberOfLines={1}>{displayName}</PlayerName>
          ) : null}
        </TextSkeleton>
      </PlayerNameCell>

      <TableCell fixedWidth={showsCash ? 48 : undefined}>
        <TextSkeleton
          show={showSkeleton}
          height={12}
          width={30}
          style={{ marginBottom: 5 }}
        >
          {imageLoaded && !showSkeleton ? <StatTitle>Wins</StatTitle> : null}
        </TextSkeleton>

        <TextSkeleton show={showSkeleton} height={16} width={20}>
          {imageLoaded && !showSkeleton ? (
            <Stat>{player.numberOfWins}</Stat>
          ) : null}
        </TextSkeleton>
      </TableCell>
      {showsCash && (
        <TableCell fixedWidth={58}>
          <TextSkeleton
            show={showSkeleton}
            height={12}
            width={30}
            style={{ marginBottom: 5 }}
          >
            {imageLoaded && !showSkeleton ? (
              <StatTitle numberOfLines={1}>Prize</StatTitle>
            ) : null}
          </TextSkeleton>

          <TextSkeleton show={showSkeleton} height={16} width={30}>
            {imageLoaded && !showSkeleton ? (
              <CashText>{formatCurrency(prizeCash, currencyType)}</CashText>
            ) : null}
          </TextSkeleton>
        </TableCell>
      )}
      {hasPrizesDistributed && (
        <TableCell fixedWidth={showsCash ? 58 : undefined}>
          <TextSkeleton
            show={showSkeleton}
            height={12}
            width={30}
            style={{ marginBottom: 5 }}
          >
            {imageLoaded && !showSkeleton ? (
              <StatTitle numberOfLines={1}>CP</StatTitle>
            ) : null}
          </TextSkeleton>

          <TextSkeleton show={showSkeleton} height={16} width={20}>
            {imageLoaded && !showSkeleton ? (
              <PrizeText>+{prizeXP}</PrizeText>
            ) : null}
          </TextSkeleton>
        </TableCell>
      )}

      <TableCell fixedWidth={showsCash ? 36 : undefined}>
        <CircleSkeleton show={showSkeleton} size={30}>
          <PrizeImage
            source={prizeSource}
            onLoad={handleImageLoad}
            onError={handleImageError}
            style={{ opacity: imageLoaded && !showSkeleton ? 1 : 0 }}
          />
        </CircleSkeleton>
      </TableCell>
    </TableRow>
  );
};

const TableRow = styled.TouchableOpacity({
  flexDirection: "row",
});

const TableCell = styled.View(({ fixedWidth }) => ({
  ...(fixedWidth ? { width: fixedWidth } : { flex: 1 }),
  justifyContent: "center",
  alignItems: "center",
  paddingTop: 15,
  paddingBottom: 15,
  borderTopWidth: 1,
  borderColor: "1px solid rgb(9, 33, 62)",
}));

const PlayerNameCell = styled.View(({ fill }) => ({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingTop: 15,
  paddingBottom: 15,
  paddingRight: 5,
  borderTopWidth: 1,
  ...(fill ? { flex: 1 } : { width: 130 }),
  borderColor: "1px solid rgb(9, 33, 62)",
}));

const PlayerName = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "white",
});

const Rank = styled.Text({
  fontSize: 14,
  color: "#00A2FF",
  fontWeight: "bold",
  //   paddingRight: 50,
});

const StatTitle = styled.Text({
  fontSize: 12,
  color: "#aaa",
  textAlign: "center",
});

const Stat = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "white",
});

const PrizeImage = styled.Image({
  width: 30,
  height: 30,
  resizeMode: "contain",
});

const PrizeText = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "#2E7D32",
  textAlign: "center",
});

const CashText = styled.Text({
  fontSize: 14,
  fontWeight: "bold",
  color: "#00A2FF",
  textAlign: "center",
});

export default PrizeContenders;
