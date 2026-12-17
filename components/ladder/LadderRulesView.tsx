import React from "react";
import { ScrollView, View } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { getLadderRules } from "@shared";

import LegalSections from "../legal/LegalSections";
import { HowToPlayBackground } from "./HowToPlayBackdrop";
import { SCREEN_BG } from "./howToPlayTheme";
import { ladderEntrantNoun } from "../../helpers/ladderEntrantNoun";
import { useAndroidTopInset } from "../../hooks/useAndroidTopInset";

const LadderRulesView: React.FC<{
  ladderType?: string;
  /** A fill-up ladder's start target (fillUpStartTarget). */
  startAtEntrants?: number;
  onBack: () => void;
}> = ({ ladderType, startAtEntrants, onBack }) => {
  const rules = getLadderRules(ladderEntrantNoun(ladderType), startAtEntrants);
  const topInset = useAndroidTopInset();

  return (
    <Screen>
      <HowToPlayBackground />
      <TopBar style={{ marginTop: topInset }}>
        <BackButton onPress={onBack} testID="ladder-rules-back">
          <Ionicons name="chevron-back" size={26} color="#ffffff" />
        </BackButton>
        <TopBarTitle>Ladder Rules</TopBarTitle>
        <View style={{ width: 26 }} />
      </TopBar>

      <ScrollView
        testID="ladder-rules-scroll"
        contentContainerStyle={{ padding: 20, gap: 20 }}
      >
        <LegalSections sections={rules} testIDPrefix="ladder-rules" />
      </ScrollView>
    </Screen>
  );
};

export default LadderRulesView;

// Same background as the How to Play guide and sign-up screens.
const Screen = styled.View({
  flex: 1,
  backgroundColor: SCREEN_BG,
});

const TopBar = styled.View({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  paddingHorizontal: 15,
  paddingVertical: 15,
});

const BackButton = styled.TouchableOpacity({
  padding: 2,
});

const TopBarTitle = styled.Text({
  color: "#ffffff",
  fontSize: 18,
  fontWeight: "bold",
});
