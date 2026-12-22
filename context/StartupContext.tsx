import React, {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import LaunchSplash from "../components/LaunchSplash/LaunchSplash";

export type StartupStep = "session" | "navigation" | "home";

const STEP_COUNT = 3;
export const MAX_STARTUP_WAIT_MS = 8000;

type ReportStep = (step: StartupStep, done: boolean) => void;

const StartupContext = createContext<ReportStep>(() => {});

/**
 * Covers the app with the launch splash until it is usable. `home` only counts
 * when Home is on screen, so a deep link is not held up by it.
 */
export const StartupProvider = ({ children }: { children: ReactNode }) => {
  const [steps, setSteps] = useState<Partial<Record<StartupStep, boolean>>>({});
  const [timedOut, setTimedOut] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);

  const reportStep = useCallback<ReportStep>((step, done) => {
    setSteps((current) =>
      current[step] === done ? current : { ...current, [step]: done },
    );
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => setTimedOut(true), MAX_STARTUP_WAIT_MS);
    return () => clearTimeout(timeout);
  }, []);

  const hideSplash = useCallback(() => setSplashVisible(false), []);

  const ready =
    timedOut ||
    Boolean(steps.session && steps.navigation && steps.home !== false);
  const progress = Object.values(steps).filter(Boolean).length / STEP_COUNT;

  return (
    <StartupContext.Provider value={reportStep}>
      <View
        testID="app-content"
        style={styles.content}
        accessibilityElementsHidden={splashVisible}
        importantForAccessibility={
          splashVisible ? "no-hide-descendants" : "auto"
        }
      >
        {children}
      </View>
      {splashVisible && (
        <LaunchSplash
          progress={progress}
          ready={ready}
          onFinished={hideSplash}
        />
      )}
    </StartupContext.Provider>
  );
};

export const useStartupStep = (step: StartupStep, done: boolean) => {
  const reportStep = useContext(StartupContext);
  useEffect(() => {
    reportStep(step, done);
  }, [reportStep, step, done]);
};

const styles = StyleSheet.create({ content: { flex: 1 } });
