import React, { useContext, useState } from "react";
import { ActivityIndicator, Alert } from "react-native";
import {
  useNavigation,
  useRoute,
  NavigationProp,
  ParamListBase,
  RouteProp,
} from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Country } from "country-state-city";
import {
  LADDER_PLAYOFF_SIZES,
  LADDER_PRE_REGISTRATION_STATUS,
  canPreRegisterForLadder,
} from "@shared";
import type { UserProfile } from "@shared/types";
import { UserContext } from "../../../context/UserContext";
import HowToPlayFlow, {
  HowToPlayButton,
  HowToPlayButtonText,
} from "../../../components/ladder/HowToPlayFlow";
import {
  getLaunchedLadderId,
  useLadderPreRegistration,
  useLadderPreRegistrations,
} from "../../../hooks/useLadderPreRegistrations";
import { sharePreRegistration } from "../../../helpers/ladderPreRegistrationDisplay";

type HowToPlayRoute = RouteProp<
  { LadderPreRegistrationHowToPlay: { preRegistrationId?: string } },
  "LadderPreRegistrationHowToPlay"
>;

const LARGEST_LADDER = Math.max(...LADDER_PLAYOFF_SIZES);

const LadderPreRegistrationHowToPlay: React.FC = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { params } = useRoute<HowToPlayRoute>();
  const { isSignedIn, registeredIds, preRegister } =
    useLadderPreRegistrations();
  const { currentUser } = useContext(UserContext) as {
    currentUser: UserProfile | null;
  };
  const [submitting, setSubmitting] = useState(false);
  const { preRegistration } = useLadderPreRegistration(
    params?.preRegistrationId,
  );
  const open = preRegistration?.status === LADDER_PRE_REGISTRATION_STATUS.OPEN;
  const launchedLadderId = getLaunchedLadderId(preRegistration);
  const maxPlayers = preRegistration?.maxPlayers ?? LARGEST_LADDER;
  const registered = preRegistration
    ? registeredIds.has(preRegistration.preRegistrationId)
    : false;

  const otherCountry =
    isSignedIn &&
    !!preRegistration &&
    !canPreRegisterForLadder(currentUser, preRegistration);
  const ladderCountry = preRegistration
    ? (Country.getCountryByCode(preRegistration.countryCode)?.name ??
      preRegistration.countryCode)
    : "";

  const handlePreRegister = async () => {
    if (!preRegistration || !open) return;
    if (!isSignedIn) {
      navigation.navigate("Login");
      return;
    }
    setSubmitting(true);
    try {
      await preRegister(preRegistration.preRegistrationId);
      navigation.goBack();
    } catch (error) {
      console.error("Failed to pre-register:", error);
      Alert.alert(
        "Couldn't pre-register",
        "Check your connection and try again.",
      );
      setSubmitting(false);
    }
  };

  const finalAction = !preRegistration ? (
    <HowToPlayButton
      primary
      onPress={() => navigation.goBack()}
      testID="pre-registration-how-to-play-done"
    >
      <HowToPlayButtonText>Got it</HowToPlayButtonText>
    </HowToPlayButton>
  ) : launchedLadderId ? (
    <HowToPlayButton
      primary
      onPress={() =>
        navigation.navigate("Ladder", { ladderId: launchedLadderId })
      }
      testID="pre-registration-how-to-play-join"
    >
      <HowToPlayButtonText>Join Now</HowToPlayButtonText>
    </HowToPlayButton>
  ) : !open ? (
    <HowToPlayButton
      disabled
      activeOpacity={1}
      testID="pre-registration-how-to-play-closed"
      style={{
        backgroundColor: "#16181B",
        borderWidth: 2,
        borderColor: "#272727ff",
      }}
    >
      <HowToPlayButtonText>Pre-registration closed</HowToPlayButtonText>
    </HowToPlayButton>
  ) : registered ? (
    <HowToPlayButton
      participant
      disabled
      activeOpacity={1}
      testID="pre-registration-how-to-play-registered"
      style={{
        backgroundColor: "#16181B",
        borderWidth: 2,
        borderColor: "#272727ff",
      }}
    >
      <Ionicons name="checkmark-circle-outline" size={16} color="#22c55e" />
      <HowToPlayButtonText>Pre-registered</HowToPlayButtonText>
    </HowToPlayButton>
  ) : otherCountry ? (
    <HowToPlayButton
      disabled
      activeOpacity={1}
      testID="pre-registration-how-to-play-other-country"
      style={{
        backgroundColor: "#16181B",
        borderWidth: 2,
        borderColor: "#272727ff",
      }}
    >
      <HowToPlayButtonText>
        {currentUser?.location?.countryCode
          ? `Only for players in ${ladderCountry}`
          : "Add your country to your profile to pre-register"}
      </HowToPlayButtonText>
    </HowToPlayButton>
  ) : (
    <HowToPlayButton
      primary
      disabled={submitting}
      onPress={handlePreRegister}
      testID="pre-registration-how-to-play-pre-register"
    >
      {submitting ? (
        <ActivityIndicator color="white" />
      ) : (
        <HowToPlayButtonText>
          {isSignedIn ? "Pre-register" : "Sign in to pre-register"}
        </HowToPlayButtonText>
      )}
    </HowToPlayButton>
  );

  return (
    <HowToPlayFlow
      ladder={
        preRegistration
          ? {
              ladderType: preRegistration.ladderType,
              entryFee: preRegistration.entryFee,
              currencyType: preRegistration.currencyType,
              payoutStructure: preRegistration.payoutStructure,
              maxPlayers,
              participantCount: maxPlayers,
            }
          : null
      }
      maxPlayers={maxPlayers}
      onClose={() => navigation.goBack()}
      onReadRules={() =>
        navigation.navigate("LadderPreRegistrationRules", {
          ladderType: preRegistration?.ladderType,
        })
      }
      finalAction={finalAction}
      variant="preRegistration"
      onInvite={
        preRegistration
          ? () => sharePreRegistration(preRegistration)
          : undefined
      }
    />
  );
};

export default LadderPreRegistrationHowToPlay;
