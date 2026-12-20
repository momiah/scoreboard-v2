import React from "react";
import { ScrollView, View } from "react-native";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import type { LegalSection } from "@shared";

import LegalSections from "./LegalSections";
import { useAndroidTopInset } from "../../hooks/useAndroidTopInset";

interface LegalDocumentScreenProps {
  title: string;
  testIDPrefix: string;
  intro: string;
  sections: LegalSection[];
  versionLine?: string;
  onBack: () => void;
  children?: React.ReactNode;
}

const LegalDocumentScreen: React.FC<LegalDocumentScreenProps> = ({
  title,
  testIDPrefix,
  intro,
  sections,
  versionLine,
  onBack,
  children,
}) => {
  const topInset = useAndroidTopInset();
  return (
    <Screen>
      <TopBar style={{ marginTop: topInset }}>
        <BackButton onPress={onBack} testID={`${testIDPrefix}-back`}>
          <Ionicons name="chevron-back" size={26} color="#ffffff" />
        </BackButton>
        <TopBarTitle>{title}</TopBarTitle>
        <View style={{ width: 26 }} />
      </TopBar>

      <ScrollView
        testID={`${testIDPrefix}-scroll`}
        contentContainerStyle={{ padding: 20, gap: 20 }}
      >
        <LegalSections
          intro={intro}
          sections={sections}
          testIDPrefix={testIDPrefix}
          versionLine={versionLine}
        />
        {children}
      </ScrollView>
    </Screen>
  );
};

export default LegalDocumentScreen;

const Screen = styled.View({
  flex: 1,
  backgroundColor: "#00152B",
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
