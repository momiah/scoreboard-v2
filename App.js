import React, { useEffect, useContext, useState } from "react";
import { Platform, Modal } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import SafeAreaView from "./components/SafeAreaView";
import { GameProvider } from "./context/GameContext";
import { UserProvider } from "./context/UserContext";
import { PopupProvider } from "./context/PopupContext";
import { LeagueProvider } from "./context/LeagueContext";
import LadderProvider from "./context/LadderContext";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recoverPendingVideoUploads } from "./helpers/recoverPendingVideoUploads";
import { Settings } from "react-native-fbsdk-next";

import { registerForPushNotificationsAsync } from "./services/pushNotifications";
import { UserContext } from "./context/UserContext";
import { usePendingUpload } from "./hooks/usePendingUpload";
import UploadToast from "./components/Toasts/UploadToast";
import Tabs from "./navigation/tabs";
import { linking } from "./navigation/linking";
import BottomToast from "./components/Toasts/BottomToast";
import { PopupContext } from "./context/PopupContext";
import { StartupProvider, useStartupStep } from "./context/StartupContext";
import VideoFullscreen from "./screens/VideoFullScreen";
import { initAppCheck } from "./services/appCheck";
import { openPushNotification } from "./helpers/notificationDestination";
import { StripeProvider } from "@stripe/stripe-react-native";
import { STRIPE_URL_SCHEME, getStripePublishableKey } from "./services/stripe";

initAppCheck();

const Stack = createStackNavigator();
const navigationRef = React.createRef();

let handledResponseId = null;
let pendingResponse = null;

const handleNotificationResponse = (response) => {
  const responseId = response?.notification?.request?.identifier;
  if (!responseId || responseId === handledResponseId) return;
  if (!navigationRef.current?.isReady()) {
    pendingResponse = response;
    return;
  }
  handledResponseId = responseId;
  pendingResponse = null;
  openPushNotification(
    navigationRef.current,
    response.notification.request.content.data,
  );
};

const handleNavigationReady = async () => {
  const launchResponse =
    pendingResponse ?? (await Notifications.getLastNotificationResponseAsync());
  if (launchResponse) handleNotificationResponse(launchResponse);
};

// ── Inner component — has access to UserContext ───────────────────────────────

const AppContent = () => {
  const { currentUser, authInitializing } = useContext(UserContext);
  const [navigationReady, setNavigationReady] = useState(false);
  useStartupStep("session", !authInitializing);
  useStartupStep("navigation", navigationReady);
  const { pendingUploads } = usePendingUpload(currentUser?.userId);
  const {
    bottomToastVisible,
    setBottomToastVisible,
    bottomToastMessage,
    bottomToastType,
    fullscreenVideo,
    closeFullscreenVideo,
  } = useContext(PopupContext);

  useEffect(() => {
    if (currentUser?.userId) {
      recoverPendingVideoUploads(currentUser.userId);
    }
  }, [currentUser?.userId]);

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking}
      onReady={() => {
        setNavigationReady(true);
        handleNavigationReady();
      }}
    >
      <BottomSheetModalProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: "rgb(3, 16, 31)" }}>
          <UploadToast pendingUploads={pendingUploads} />
          <BottomToast
            visible={bottomToastVisible}
            message={bottomToastMessage}
            type={bottomToastType}
            onHide={() => setBottomToastVisible(false)}
          />
          <Stack.Navigator
            screenOptions={{ headerShown: false }}
            cardStyle={{ backgroundColor: "rgb(3, 16, 31)" }}
          >
            <Stack.Screen name="Tabs" component={Tabs} />
          </Stack.Navigator>

          {/* ── Global fullscreen video — lives above FlatList scope ── */}
          <Modal
            visible={!!fullscreenVideo}
            animationType="slide"
            statusBarTranslucent
            presentationStyle="fullScreen"
            supportedOrientations={["portrait", "landscape"]}
            onRequestClose={closeFullscreenVideo}
          >
            {fullscreenVideo && (
              <VideoFullscreen
                videoUrl={fullscreenVideo.videoUrl}
                startTime={fullscreenVideo.startTime}
                onClose={closeFullscreenVideo}
              />
            )}
          </Modal>
        </SafeAreaView>
      </BottomSheetModalProvider>
    </NavigationContainer>
  );
};

// ── Root component ────────────────────────────────────────────────────────────

export default function App() {
  useEffect(() => {
    Settings.initializeSDK();

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    const setupNotifications = async () => {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== "granted") {
        console.log("Notification permissions not granted");
        return;
      }

      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "default",
          importance: Notifications.AndroidImportance.MAX,
          sound: "default",
          enableVibration: true,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#FF231F7C",
        });
      }

      try {
        const userId = await AsyncStorage.getItem("userId");
        if (userId) {
          await registerForPushNotificationsAsync(userId);
        }
      } catch (error) {
        console.error("App.js: Error registering push notifications:", error);
      }
    };

    setupNotifications();

    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );

    const backgroundSubscription =
      Notifications.addNotificationReceivedListener((notification) => {
        console.log(
          "Notification received in background:",
          JSON.stringify(notification, null, 2),
        );
      });

    return () => {
      subscription.remove();
      backgroundSubscription.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StripeProvider
        publishableKey={getStripePublishableKey()}
        urlScheme={STRIPE_URL_SCHEME}
      >
        <StartupProvider>
          <SafeAreaProvider>
          <PopupProvider>
            <UserProvider>
              <LeagueProvider>
                <LadderProvider>
                  <GameProvider>
                    <AppContent />
                  </GameProvider>
                </LadderProvider>
              </LeagueProvider>
            </UserProvider>
          </PopupProvider>
        </SafeAreaProvider>
        </StartupProvider>
      </StripeProvider>
    </GestureHandlerRootView>
  );
}
