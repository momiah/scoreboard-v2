import React from "react";
import { ScrollView, View } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import LadderTermsList from "./LadderTermsContent";
import { useAndroidTopInset } from "../../hooks/useAndroidTopInset";
import { SCREEN_BG } from "./howToPlayTheme";

const LadderTermsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const topInset = useAndroidTopInset();
  return (
    <Screen>
      <TopBar style={{ marginTop: topInset }}>
        <BackButton onPress={onBack} testID="ladder-terms-back">
          <Ionicons name="chevron-back" size={26} color="#ffffff" />
        </BackButton>
        <TopBarTitle>Terms &amp; Conditions</TopBarTitle>
        <View style={{ width: 26 }} />
      </TopBar>

      <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
        <LadderTermsList />
      </ScrollView>
    </Screen>
  );
};

export default LadderTermsView;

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
