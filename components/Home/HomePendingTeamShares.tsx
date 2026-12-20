import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NavigationProp, ParamListBase } from "@react-navigation/native";

import { Banner, BannerText } from "../ladder/TeamEntryBanner";
import { usePendingLadderTeamShares } from "../../hooks/usePendingLadderTeamShares";

/** Paid doubles: one prompt per ladder where the user's partner has paid and the user still owes their share. */
const HomePendingTeamShares: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const shares = usePendingLadderTeamShares();

  return (
    <>
      {shares.map((share) => (
        <Banner
          key={share.teamKey}
          testID={`home-pending-team-share-${share.ladderId}`}
          activeOpacity={0.85}
          style={{ marginHorizontal: 0 }}
          onPress={() => navigation.navigate("Ladder", { ladderId: share.ladderId, tab: "Summary" })}
        >
          <Ionicons name="time-outline" size={18} color="#FAB234" />
          <BannerText>
            {`${share.partnerName} has paid their share of ${share.ladderName}. Pay yours to join.`}
          </BannerText>
          <Ionicons name="chevron-forward" size={18} color="#FAB234" />
        </Banner>
      ))}
    </>
  );
};

export default HomePendingTeamShares;
