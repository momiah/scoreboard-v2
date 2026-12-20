import React, { useContext, useState } from "react";
import { TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import styled from "styled-components/native";
import { useNavigation } from "@react-navigation/native";
import type { NavigationProp, ParamListBase } from "@react-navigation/native";

import { PopupContext } from "../../context/PopupContext";
import {
  EMAIL_CHECK_FAILED_MESSAGE,
  EMAIL_MAX_LENGTH,
  checkEmailExists,
  normaliseEmail,
  validateEmail,
  validatePassword,
} from "../../screens/Authentication/createAccount";
import type { SocialSignupParams } from "../../screens/Authentication/socialAuth";
import AuthLayout from "./AuthLayout";
import {
  AuthField,
  OrDivider,
  PrimaryButton,
  SocialButtons,
} from "./formParts";
import { BLUE, MUTED } from "./SignupChrome";
import { useSocialAuth } from "./useSocialAuth";
import type { ProfileLookup } from "./useSocialAuth";

interface SignupAccountStepProps {
  getUserById: ProfileLookup;
  onBack: () => void;
  onLogin: () => void;
  onEmailAccepted: (email: string, password: string) => void;
  onSocialExisting: (profile: Record<string, unknown>, method: string) => void;
  onSocialNeedsSignup: (params: SocialSignupParams) => void;
}

const SignupAccountStep: React.FC<SignupAccountStepProps> = ({
  getUserById,
  onBack,
  onLogin,
  onEmailAccepted,
  onSocialExisting,
  onSocialNeedsSignup,
}) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const { showBottomToast } = useContext(PopupContext);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const mismatch = confirm.length > 0 && confirm !== password;
  const canCreate = confirm.length > 0 && !mismatch;
  const social = useSocialAuth({
    getUserById,
    onExisting: onSocialExisting,
    onNeedsSignup: onSocialNeedsSignup,
  });

  const onCreate = async () => {
    if (checkingEmail) return;
    const cleanEmail = normaliseEmail(email);
    const emailResult = validateEmail(cleanEmail);
    const passwordResult = validatePassword(password);
    setEmailError(emailResult === true ? "" : emailResult);
    setPasswordError(passwordResult === true ? "" : passwordResult);
    setConfirmTouched(true);
    if (emailResult !== true || passwordResult !== true) return;
    if (!canCreate) return;
    // Stop here if the email is already registered. createAccount still
    // catches auth/email-already-in-use later in case of a race.
    setCheckingEmail(true);
    try {
      if (await checkEmailExists(email)) {
        setEmailError("Email already registered");
        return;
      }
    } catch {
      // Fail closed like the username check: an unknown result never passes.
      showBottomToast(EMAIL_CHECK_FAILED_MESSAGE, "error");
      return;
    } finally {
      setCheckingEmail(false);
    }
    onEmailAccepted(cleanEmail, password);
  };

  return (
    <AuthLayout
      subtitle="One account for every game that counts."
      brand="logo"
      cardGlow={false}
      cardTransparent
      align="top"
      onBack={onBack}
      testIDPrefix="signup-account"
      footer={
        <LoginRow>
          <LoginMuted>Already have an account? </LoginMuted>
          <TouchableOpacity onPress={onLogin} testID="signup-account-login">
            <LoginLink>Log in</LoginLink>
          </TouchableOpacity>
        </LoginRow>
      }
    >
      <SocialButtons
        busy={social.busy}
        onApple={() => social.run("apple")}
        onGoogle={() => social.run("google")}
        compact
        testIDPrefix="signup-account"
      />
      <OrDivider label="or use email" />

      <AuthField
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={EMAIL_MAX_LENGTH}
        error={emailError}
        testID="signup-account-email"
      />
      <AuthField
        icon="lock-closed-outline"
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        error={passwordError}
        testID="signup-account-password"
        right={
          <TouchableOpacity
            onPress={() => setShowPassword((current) => !current)}
            hitSlop={10}
            testID="signup-account-password-toggle"
            accessibilityRole="button"
            accessibilityLabel={
              showPassword ? "Hide password" : "Show password"
            }
          >
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={20}
              color={MUTED}
            />
          </TouchableOpacity>
        }
      />

      <AuthField
        icon="lock-closed-outline"
        value={confirm}
        onChangeText={setConfirm}
        onBlur={() => setConfirmTouched(true)}
        placeholder="Confirm password"
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        error={
          mismatch && (confirmTouched || confirm.length >= password.length)
            ? "Passwords don't match"
            : ""
        }
        testID="signup-account-confirm"
      />

      <Hint>At least 6 characters</Hint>

      <PrimaryButton
        label="Create account"
        onPress={onCreate}
        loading={checkingEmail}
        disabled={social.busy !== null || !canCreate}
        testID="signup-account-create"
      />

      <LegalNotice testID="signup-account-legal">
        <LegalText>By creating an account you accept our </LegalText>
        <TouchableOpacity
          onPress={() => navigation.navigate("TermsOfUse")}
          testID="signup-account-terms-link"
        >
          <LegalLink>Terms of Use</LegalLink>
        </TouchableOpacity>
        <LegalText> and </LegalText>
        <TouchableOpacity
          onPress={() => navigation.navigate("PrivacyPolicy")}
          testID="signup-account-privacy-link"
        >
          <LegalLink>Privacy Policy</LegalLink>
        </TouchableOpacity>
        <LegalText>.</LegalText>
      </LegalNotice>
    </AuthLayout>
  );
};

const Hint = styled.Text({
  color: MUTED,
  fontSize: 12,
  marginTop: -4,
  marginLeft: 4,
});

const LoginRow = styled.View({
  flexDirection: "row",
  justifyContent: "center",
  alignItems: "center",
});

const LoginMuted = styled.Text({
  color: MUTED,
  fontSize: 14,
});

const LegalNotice = styled.View({
  flexDirection: "row",
  flexWrap: "wrap",
  justifyContent: "center",
});

const LegalText = styled.Text({
  color: MUTED,
  fontSize: 12,
  lineHeight: "18px",
});

const LegalLink = styled.Text({
  color: BLUE,
  fontSize: 12,
  lineHeight: "18px",
  fontWeight: "bold",
});

const LoginLink = styled.Text({
  color: BLUE,
  fontSize: 14,
  fontWeight: "bold",
});

export default SignupAccountStep;
