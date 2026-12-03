import React, { useContext } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import type {
  NavigationProp,
  ParamListBase,
  RouteProp,
} from "@react-navigation/native";

import LadderRulesView from "../../../components/ladder/LadderRulesView";
import { LadderContext } from "../../../context/LadderContext";
import { fillUpStartTarget } from "../../../helpers/ladderPhases";

const LadderRules: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route =
    useRoute<RouteProp<Record<string, { ladderId?: string }>, string>>();
  const { ladderById } = useContext(LadderContext);
  const ladder =
    ladderById && ladderById.ladderId === route.params?.ladderId
      ? ladderById
      : null;

  return (
    <LadderRulesView
      ladderType={ladder?.ladderType}
      startAtEntrants={fillUpStartTarget(ladder)}
      onBack={() => navigation.goBack()}
    />
  );
};

export default LadderRules;
