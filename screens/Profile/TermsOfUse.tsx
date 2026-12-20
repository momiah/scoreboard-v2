import React from "react";
import styled from "styled-components/native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { TERMS_OF_USE, TERMS_OF_USE_INTRO } from "@shared";

import LegalDocumentScreen from "../../components/legal/LegalDocumentScreen";

type Navigation = { goBack: () => void; navigate: (screen: string) => void };

const TermsOfUse = ({ navigation }: { navigation: Navigation }) => (
  <LegalDocumentScreen
    title="Terms of Use"
    testIDPrefix="terms-of-use"
    intro={TERMS_OF_USE_INTRO}
    sections={TERMS_OF_USE}
    onBack={() => navigation.goBack()}
  >
    <PrivacyLink
      testID="terms-of-use-privacy-link"
      onPress={() => navigation.navigate("PrivacyPolicy")}
    >
      <PrivacyText>Read our Privacy Policy</PrivacyText>
      <Ionicons name="chevron-forward" size={16} color="#00A2FF" />
    </PrivacyLink>
  </LegalDocumentScreen>
);

export default TermsOfUse;

const PrivacyLink = styled.TouchableOpacity({
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  paddingVertical: 12,
});

const PrivacyText = styled.Text({
  color: "#00A2FF",
  fontSize: 14,
  fontWeight: "bold",
});
