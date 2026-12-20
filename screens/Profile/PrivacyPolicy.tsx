import React from "react";

import {
  PRIVACY_POLICY,
  PRIVACY_POLICY_INTRO,
  PRIVACY_POLICY_VERSION_LINE,
} from "@shared";

import LegalDocumentScreen from "../../components/legal/LegalDocumentScreen";

const PrivacyPolicy = ({
  navigation,
}: {
  navigation: { goBack: () => void };
}) => (
  <LegalDocumentScreen
    title="Privacy Policy"
    testIDPrefix="privacy-policy"
    intro={PRIVACY_POLICY_INTRO}
    sections={PRIVACY_POLICY}
    versionLine={PRIVACY_POLICY_VERSION_LINE}
    onBack={() => navigation.goBack()}
  />
);

export default PrivacyPolicy;
