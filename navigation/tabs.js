import React, {
  useContext,
  useEffect,
  //  useState
} from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import Home from "../screens/Home/Home";
import Leagues from "../screens/Home/Leagues/Leagues";
import Clubs from "../screens/Home/Clubs/Clubs";
import League from "../screens/Home/Leagues/League";
import Club from "../screens/Home/Clubs/Club";
import Tournament from "../screens/Home/Tournaments/Tournament";
import Ladder from "../screens/Home/Ladders/Ladder";
import LadderRules from "../screens/Home/Ladders/LadderRules";
import LadderHowToPlay from "../screens/Home/Ladders/LadderHowToPlay";
import LadderTerms from "../screens/Home/Ladders/LadderTerms";
import MatchDetails from "../screens/Home/Ladders/MatchDetails";
import LadderStandings from "../screens/Home/Ladders/LadderStandings";
import SelectDoublesTeam from "../screens/Home/Ladders/SelectDoublesTeam";
import LadderTeamEntry from "../screens/Home/Ladders/LadderTeamEntry";
import CreateTeam from "../screens/Home/Ladders/CreateTeam";
import TeamDetails from "../components/Modals/TeamDetailsModal";
import PlayerDetails from "../components/Modals/PlayerDetailsModal";
import TeamSettings from "../screens/Home/Ladders/TeamSettings";
import LadderMenu from "../screens/Home/Ladders/LadderMenu";
import LadderPostedMatches from "../screens/Home/Ladders/LadderPostedMatches";
import PlayoffMatchDetails from "../screens/Home/Ladders/PlayoffMatchDetails";
import MatchDetailsMenu from "../screens/Home/Ladders/MatchDetailsMenu";
import MatchFeedback from "../screens/Home/Ladders/MatchFeedback";
import UserProfile from "../screens/Profile/UserProfile";
import ProfileMenu from "../screens/Profile/ProfileMenu";
import EditProfile from "../screens/Profile/EditProfile";
import Notifications from "../screens/Notifications";
import AllPlayers from "../screens/Home/AllPlayers";
import Ionicons from "@expo/vector-icons/Ionicons";
import Login from "../screens/Authentication/Login";
import SignupIntroScreen from "../screens/Authentication/SignupIntroScreen";
import EditLeague from "../screens/Home/Leagues/EditLeague";
import PendingInvites from "../screens/Home/Settings/PendingInvites";
import UserPendingInvites from "../screens/Profile/UserPendingInvites";
import CompetitionPendingRequests from "../screens/Home/Settings/CompetitionPendingRequests";
import LeagueSettings from "../screens/Home/Leagues/LeagueSettings";
import AssignAdmin from "../screens/Home/Settings/AssignAdmin";
import RemovePlayers from "../screens/Home/Settings/RemovePlayers";
import AccountSupport from "../screens/Profile/AccountSupport";
import TermsOfUse from "../screens/Profile/TermsOfUse";
import UserFeedback from "../screens/Profile/UserFeedback";
import PendingRequests from "../screens/Profile/PendingRequests";
import BulkGamePublisher from "../screens/Home/Leagues/BulkGamePublisher";
import TournamentSettings from "../screens/Home/Tournaments/TournamentSettings";
import ClubSettings from "../screens/Home/Clubs/ClubSettings";
import ClubPendingRequests from "../screens/Home/Clubs/ClubPendingRequests";
import ClubPendingInvites from "../screens/Home/Clubs/ClubPendingInvites";
import EditClub from "../screens/Home/Clubs/EditClub";
import ClubAssignAdmin from "../screens/Home/Settings/ClubAssignAdmin";
import ClubRemoveMembers from "../screens/Home/Settings/ClubRemoveMembers";
import BulkFixturesPublisher from "../screens/Home/Tournaments/BulkFixturesPublisher";
import EditTournament from "../screens/Home/Tournaments/EditTournament";
import Tournaments from "../screens/Home/Tournaments/Tournaments";
import FAQ from "../screens/Profile/FAQ";
import LinkedAccounts from "../screens/Profile/LinkedAccounts";
import PrizeBankDetails from "../screens/Profile/PrizeBankDetails";
import PaymentHistory from "../screens/Profile/PaymentHistory";
import Chats from "../screens/Chats";
import CompetitionsScreen from "../screens/Competition/CompetitionScreen";
import LadderPreRegistrations from "../screens/Home/LadderPreRegistration/LadderPreRegistrations";
import LadderPreRegistrationSignup from "../screens/Home/LadderPreRegistration/LadderPreRegistrationSignup";
import LadderPreRegistrationHowToPlay from "../screens/Home/LadderPreRegistration/LadderPreRegistrationHowToPlay";
import LadderPreRegistrationRules from "../screens/Home/LadderPreRegistration/LadderPreRegistrationRules";
import LadderPreRegistrationTerms from "../screens/Home/LadderPreRegistration/LadderPreRegistrationTerms";
import { UserContext } from "../context/UserContext";
import { LeagueContext } from "../context/LeagueContext";
// import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";
import { View } from "react-native";
import InvitePlayer from "../screens/InvitePlayer";
import GameScreen from "../screens/GameScreen";
import GameDisputeScreen from "../screens/GameDisputeScreen";
// import { getUnitId } from "../utils/getAdMobUnitId";
// import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";
// const BANNER_UNIT_ID = getUnitId();
import { useNavigation } from "@react-navigation/native";

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

const UNREAD_DOT_BADGE_STYLE = {
  backgroundColor: "red",
  minWidth: 16,
  maxHeight: 16,
  borderRadius: 8,
  borderWidth: 2,
  borderColor: "rgb(3, 16, 31)",
  transform: [{ translateX: -2 }, { translateY: 4 }],
};

// Ladder screens are reachable from notifications/chats/profile, so they must be
// registered in every stack (like League/Tournament). Centralised here to avoid
// per-stack drift.
const renderLadderScreens = () => (
  <>
    <Stack.Screen name="Ladder" component={Ladder} />
    <Stack.Screen name="LadderRules" component={LadderRules} />
    <Stack.Screen name="LadderHowToPlay" component={LadderHowToPlay} />
    <Stack.Screen name="LadderTerms" component={LadderTerms} />
    <Stack.Screen name="MatchDetails" component={MatchDetails} />
    <Stack.Screen name="LadderStandings" component={LadderStandings} />
    <Stack.Screen name="SelectDoublesTeam" component={SelectDoublesTeam} />
    <Stack.Screen name="LadderTeamEntry" component={LadderTeamEntry} />
    <Stack.Screen name="CreateTeam" component={CreateTeam} />
    <Stack.Screen name="TeamDetails" component={TeamDetails} />
    <Stack.Screen name="PlayerDetails" component={PlayerDetails} />
    <Stack.Screen name="TeamSettings" component={TeamSettings} />
    <Stack.Screen name="LadderMenu" component={LadderMenu} />
    <Stack.Screen name="LadderPostedMatches" component={LadderPostedMatches} />
    <Stack.Screen name="PlayoffMatchDetails" component={PlayoffMatchDetails} />
    <Stack.Screen name="MatchDetailsMenu" component={MatchDetailsMenu} />
    <Stack.Screen name="MatchFeedback" component={MatchFeedback} />
  </>
);

// The Ladders list and its pre-registration screens, opened from Home and from
// "Join a Ladder" in Competitions.
const renderLadderListScreens = () => (
  <>
    <Stack.Screen
      name="LadderPreRegistrations"
      component={LadderPreRegistrations}
    />
    <Stack.Screen
      name="LadderPreRegistrationSignup"
      component={LadderPreRegistrationSignup}
    />
    <Stack.Screen
      name="LadderPreRegistrationHowToPlay"
      component={LadderPreRegistrationHowToPlay}
    />
    <Stack.Screen
      name="LadderPreRegistrationRules"
      component={LadderPreRegistrationRules}
    />
    <Stack.Screen
      name="LadderPreRegistrationTerms"
      component={LadderPreRegistrationTerms}
    />
  </>
);

const HomeStack = () => {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      initialRouteName="HomeMain"
    >
      <Stack.Screen name="HomeMain" component={Home} />
      <Stack.Screen name="Leagues" component={Leagues} />
      <Stack.Screen name="Clubs" component={Clubs} />
      <Stack.Screen name="EditLeague" component={EditLeague} />
      <Stack.Screen name="LeagueSettings" component={LeagueSettings} />
      <Stack.Screen name="PendingInvites" component={PendingInvites} />
      <Stack.Screen name="AssignAdmin" component={AssignAdmin} />
      <Stack.Screen name="RemovePlayers" component={RemovePlayers} />
      <Stack.Screen name="League" component={League} />
      {renderLadderScreens()}
      <Stack.Screen name="Club" component={Club} />
      <Stack.Screen name="ClubSettings" component={ClubSettings} />
      <Stack.Screen
        name="ClubPendingRequests"
        component={ClubPendingRequests}
      />
      <Stack.Screen name="ClubPendingInvites" component={ClubPendingInvites} />
      <Stack.Screen name="EditClub" component={EditClub} />
      <Stack.Screen name="ClubAssignAdmin" component={ClubAssignAdmin} />
      <Stack.Screen name="ClubRemoveMembers" component={ClubRemoveMembers} />
      <Stack.Screen name="UserProfile" component={UserProfile} />
      <Stack.Screen name="UserFeedback" component={UserFeedback} />
      <Stack.Screen name="ProfileMenu" component={ProfileMenu} />
      <Stack.Screen name="AccountSupport" component={AccountSupport} />
      <Stack.Screen name="TermsOfUse" component={TermsOfUse} />
      <Stack.Screen name="PendingRequests" component={PendingRequests} />
      <Stack.Screen name="UserPendingInvites" component={UserPendingInvites} />
      <Stack.Screen
        name="CompetitionPendingRequests"
        component={CompetitionPendingRequests}
      />
      <Stack.Screen name="AllPlayers" component={AllPlayers} />
      <Stack.Screen name="BulkGamePublisher" component={BulkGamePublisher} />
      <Stack.Screen name="FAQ" component={FAQ} />
      <Stack.Screen name="LinkedAccounts" component={LinkedAccounts} />
      <Stack.Screen name="PrizeBankDetails" component={PrizeBankDetails} />
      <Stack.Screen name="PaymentHistory" component={PaymentHistory} />
      <Stack.Screen name="Tournament" component={Tournament} />
      <Stack.Screen name="Tournaments" component={Tournaments} />
      <Stack.Screen name="InvitePlayer" component={InvitePlayer} />
      <Stack.Screen name="GameScreen" component={GameScreen} />
      <Stack.Screen name="GameDisputeScreen" component={GameDisputeScreen} />
      <Stack.Screen
        name="BulkFixturesPublisher"
        component={BulkFixturesPublisher}
      />
      <Stack.Screen name="TournamentSettings" component={TournamentSettings} />
      <Stack.Screen name="EditTournament" component={EditTournament} />
      {renderLadderListScreens()}

      <Stack.Screen name="Login" component={Login} />
      <Stack.Screen name="SignupIntro" component={SignupIntroScreen} />
    </Stack.Navigator>
  );
};

const ProfileStack = () => {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      initialRouteName="UserProfile"
    >
      <Stack.Screen name="UserProfile" component={UserProfile} />
      <Stack.Screen name="League" component={League} />
      <Stack.Screen name="Club" component={Club} />
      <Stack.Screen name="ClubSettings" component={ClubSettings} />
      <Stack.Screen
        name="ClubPendingRequests"
        component={ClubPendingRequests}
      />
      <Stack.Screen name="ClubPendingInvites" component={ClubPendingInvites} />
      <Stack.Screen name="EditClub" component={EditClub} />
      <Stack.Screen name="ClubAssignAdmin" component={ClubAssignAdmin} />
      <Stack.Screen name="ClubRemoveMembers" component={ClubRemoveMembers} />
      <Stack.Screen name="EditLeague" component={EditLeague} />
      <Stack.Screen name="LeagueSettings" component={LeagueSettings} />
      <Stack.Screen name="PendingInvites" component={PendingInvites} />
      <Stack.Screen name="AssignAdmin" component={AssignAdmin} />
      <Stack.Screen name="RemovePlayers" component={RemovePlayers} />
      <Stack.Screen name="ProfileMenu" component={ProfileMenu} />
      <Stack.Screen name="BulkGamePublisher" component={BulkGamePublisher} />
      <Stack.Screen name="FAQ" component={FAQ} />
      <Stack.Screen name="UserPendingInvites" component={UserPendingInvites} />
      <Stack.Screen
        name="CompetitionPendingRequests"
        component={CompetitionPendingRequests}
      />
      <Stack.Screen name="EditProfile" component={EditProfile} />
      {renderLadderScreens()}
      <Stack.Screen name="UserFeedback" component={UserFeedback} />
      <Stack.Screen name="AccountSupport" component={AccountSupport} />
      <Stack.Screen name="TermsOfUse" component={TermsOfUse} />
      <Stack.Screen name="PendingRequests" component={PendingRequests} />
      <Stack.Screen name="LinkedAccounts" component={LinkedAccounts} />
      <Stack.Screen name="PrizeBankDetails" component={PrizeBankDetails} />
      <Stack.Screen name="PaymentHistory" component={PaymentHistory} />
      <Stack.Screen name="InvitePlayer" component={InvitePlayer} />
      <Stack.Screen name="Login" component={Login} />
      <Stack.Screen name="SignupIntro" component={SignupIntroScreen} />
      <Stack.Screen name="Tournament" component={Tournament} />
      <Stack.Screen name="Tournaments" component={Tournaments} />
      <Stack.Screen name="GameScreen" component={GameScreen} />
      <Stack.Screen name="GameDisputeScreen" component={GameDisputeScreen} />
      <Stack.Screen
        name="BulkFixturesPublisher"
        component={BulkFixturesPublisher}
      />
      <Stack.Screen name="TournamentSettings" component={TournamentSettings} />
      <Stack.Screen name="EditTournament" component={EditTournament} />
    </Stack.Navigator>
  );
};

const ChatsStack = () => {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      initialRouteName="Chats"
    >
      <Stack.Screen name="Chats" component={Chats} />
      {renderLadderScreens()}
      <Stack.Screen name="League" component={League} />
      <Stack.Screen name="Club" component={Club} />
      <Stack.Screen name="ClubSettings" component={ClubSettings} />
      <Stack.Screen
        name="ClubPendingRequests"
        component={ClubPendingRequests}
      />
      <Stack.Screen name="ClubPendingInvites" component={ClubPendingInvites} />
      <Stack.Screen name="EditClub" component={EditClub} />
      <Stack.Screen name="ClubAssignAdmin" component={ClubAssignAdmin} />
      <Stack.Screen name="ClubRemoveMembers" component={ClubRemoveMembers} />
      <Stack.Screen name="EditLeague" component={EditLeague} />
      <Stack.Screen name="LeagueSettings" component={LeagueSettings} />
      <Stack.Screen name="PendingInvites" component={PendingInvites} />
      <Stack.Screen name="AssignAdmin" component={AssignAdmin} />
      <Stack.Screen name="RemovePlayers" component={RemovePlayers} />
      <Stack.Screen name="UserProfile" component={UserProfile} />
      <Stack.Screen name="ProfileMenu" component={ProfileMenu} />
      <Stack.Screen name="UserFeedback" component={UserFeedback} />
      <Stack.Screen name="AccountSupport" component={AccountSupport} />
      <Stack.Screen name="TermsOfUse" component={TermsOfUse} />
      <Stack.Screen name="PendingRequests" component={PendingRequests} />
      <Stack.Screen name="UserPendingInvites" component={UserPendingInvites} />
      <Stack.Screen
        name="CompetitionPendingRequests"
        component={CompetitionPendingRequests}
      />
      <Stack.Screen name="Login" component={Login} />
      <Stack.Screen name="SignupIntro" component={SignupIntroScreen} />
      <Stack.Screen name="BulkGamePublisher" component={BulkGamePublisher} />
      <Stack.Screen name="InvitePlayer" component={InvitePlayer} />
      <Stack.Screen name="FAQ" component={FAQ} />
      <Stack.Screen name="LinkedAccounts" component={LinkedAccounts} />
      <Stack.Screen name="PrizeBankDetails" component={PrizeBankDetails} />
      <Stack.Screen name="PaymentHistory" component={PaymentHistory} />
      <Stack.Screen name="Tournament" component={Tournament} />
      <Stack.Screen name="Tournaments" component={Tournaments} />
      <Stack.Screen name="GameScreen" component={GameScreen} />
      <Stack.Screen name="GameDisputeScreen" component={GameDisputeScreen} />
      <Stack.Screen
        name="BulkFixturesPublisher"
        component={BulkFixturesPublisher}
      />
      <Stack.Screen name="TournamentSettings" component={TournamentSettings} />
      <Stack.Screen name="EditTournament" component={EditTournament} />
    </Stack.Navigator>
  );
};

const CompetitionsStack = () => {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      initialRouteName="CompetitionsList"
    >
      <Stack.Screen name="CompetitionsList" component={CompetitionsScreen} />
      <Stack.Screen name="League" component={League} />
      <Stack.Screen name="Club" component={Club} />
      <Stack.Screen name="ClubSettings" component={ClubSettings} />
      <Stack.Screen
        name="ClubPendingRequests"
        component={ClubPendingRequests}
      />
      <Stack.Screen name="ClubPendingInvites" component={ClubPendingInvites} />
      <Stack.Screen name="EditClub" component={EditClub} />
      <Stack.Screen name="ClubAssignAdmin" component={ClubAssignAdmin} />
      <Stack.Screen name="ClubRemoveMembers" component={ClubRemoveMembers} />
      <Stack.Screen name="EditLeague" component={EditLeague} />
      <Stack.Screen name="LeagueSettings" component={LeagueSettings} />
      <Stack.Screen name="PendingInvites" component={PendingInvites} />
      <Stack.Screen name="AssignAdmin" component={AssignAdmin} />
      <Stack.Screen name="RemovePlayers" component={RemovePlayers} />
      <Stack.Screen name="UserProfile" component={UserProfile} />
      <Stack.Screen name="ProfileMenu" component={ProfileMenu} />
      <Stack.Screen name="UserFeedback" component={UserFeedback} />
      <Stack.Screen name="AccountSupport" component={AccountSupport} />
      <Stack.Screen name="TermsOfUse" component={TermsOfUse} />
      <Stack.Screen name="UserPendingInvites" component={UserPendingInvites} />
      <Stack.Screen
        name="CompetitionPendingRequests"
        component={CompetitionPendingRequests}
      />
      <Stack.Screen name="PendingRequests" component={PendingRequests} />
      <Stack.Screen name="Login" component={Login} />
      <Stack.Screen name="SignupIntro" component={SignupIntroScreen} />
      <Stack.Screen name="BulkGamePublisher" component={BulkGamePublisher} />
      <Stack.Screen name="InvitePlayer" component={InvitePlayer} />
      <Stack.Screen name="FAQ" component={FAQ} />
      <Stack.Screen name="LinkedAccounts" component={LinkedAccounts} />
      <Stack.Screen name="PrizeBankDetails" component={PrizeBankDetails} />
      <Stack.Screen name="PaymentHistory" component={PaymentHistory} />
      <Stack.Screen name="Tournament" component={Tournament} />
      <Stack.Screen name="Tournaments" component={Tournaments} />
      <Stack.Screen name="GameScreen" component={GameScreen} />
      <Stack.Screen name="GameDisputeScreen" component={GameDisputeScreen} />
      <Stack.Screen
        name="BulkFixturesPublisher"
        component={BulkFixturesPublisher}
      />
      <Stack.Screen name="TournamentSettings" component={TournamentSettings} />
      <Stack.Screen name="EditTournament" component={EditTournament} />
      <Stack.Screen name="Notifications" component={Notifications} />
      {renderLadderScreens()}
      {renderLadderListScreens()}
    </Stack.Navigator>
  );
};

const TabIcon = ({ name, color, size }) => {
  return (
    <View
      style={{
        width: 24,
        height: 24,
        marginTop: 5,
      }}
    >
      <Ionicons name={name} size={size} color={color} />
    </View>
  );
};

const Tabs = () => {
  const navigation = useNavigation();
  const { chatSummaries, notifications, unreadNotificationCount, currentUser } =
    useContext(UserContext);
  const { clubNavigationId } = useContext(LeagueContext);
  // const [showAd, setShowAd] = useState(true);

  const unreadChats = chatSummaries.filter(
    (chat) => chat.isRead === false,
  ).length;

  const hasUnreadNotifications = unreadNotificationCount > 0;

  let initialRouteName = "Profile";
  if (!currentUser) {
    initialRouteName = "Home";
  } else if (notifications.length === 0 || hasUnreadNotifications) {
    initialRouteName = "Competitions";
  }

  useEffect(() => {
    if (!clubNavigationId) return;
    // Tabs screen is registered on the root Stack as "Tabs"; `Home` lives on the inner Tab navigator.
    navigation.navigate("Tabs", {
      screen: "Home",
      params: {
        screen: "Club",
        params: {
          clubId: clubNavigationId,
          primaryTab: "Feed",
        },
      },
    });
  }, [clubNavigationId, navigation]);

  return (
    <>
      <Tab.Navigator
        initialRouteName={initialRouteName}
        screenOptions={({ route }) => ({
          tabBarActiveBackgroundColor: "rgb(3, 16, 31)",
          tabBarInactiveBackgroundColor: "rgb(3, 16, 31)",
          tabBarActiveTintColor: "#FFD700",
          tabBarInactiveTintColor: "#A9A9A9",
          tabBarIcon: ({ focused, color, size }) => {
            let iconName;

            if (route.name === "Home") {
              iconName = focused ? "home" : "home-outline";
              return <TabIcon name={iconName} color={color} size={size} />;
            } else if (route.name === "Competitions") {
              iconName = focused ? "trophy" : "trophy-outline";
              return <TabIcon name={iconName} color={color} size={size} />;
            } else if (route.name === "Profile") {
              iconName = focused ? "person" : "person-outline";
              return <TabIcon name={iconName} color={color} size={size} />;
            } else if (route.name === "ChatsTab") {
              iconName = focused ? "chatbubbles" : "chatbubbles-outline";

              return <TabIcon name={iconName} color={color} size={size} />;
            }
          },
          tabBarStyle: {
            borderTopWidth: 1,
            borderTopColor: "#262626",
          },
          tabBarLabel: () => null,
          headerShown: false,
        })}
      >
        <Tab.Screen
          name="Home"
          component={HomeStack}
          options={{ tabBarButtonTestID: "tab-home" }}
        />
        <Tab.Screen
          name="Competitions"
          component={CompetitionsStack}
          options={{
            tabBarButtonTestID: "tab-competitions",
            tabBarBadge: hasUnreadNotifications ? "" : null,
            tabBarBadgeStyle: UNREAD_DOT_BADGE_STYLE,
          }}
        />

        <Tab.Screen
          name="ChatsTab"
          component={ChatsStack}
          options={{
            tabBarButtonTestID: "tab-chats",
            tabBarBadge: unreadChats > 0 ? "" : null,
            tabBarBadgeStyle: UNREAD_DOT_BADGE_STYLE,
          }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileStack}
          options={{ tabBarButtonTestID: "tab-profile" }}
        />
      </Tab.Navigator>

      {/* {showAd && (
        <View style={{ width: "100%", alignItems: "center" }}>
          <BannerAd
            unitId={BANNER_UNIT_ID}
            size={BannerAdSize.FULL_BANNER}
            onAdFailedToLoad={(error) => {
              console.error("Ad failed to load:", error);
              setShowAd(false);
            }}
            onAdLoaded={() => {
              console.log("Ad loaded successfully");
            }}
            requestOptions={{
              requestNonPersonalizedAdsOnly: false,
              networkExtras: { collapsible: "bottom" },
            }}
          />
        </View>
      )} */}
    </>
  );
};

export default Tabs;
