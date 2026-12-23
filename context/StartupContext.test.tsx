import React from "react";
import { Text } from "react-native";
// @ts-expect-error react-test-renderer ships no types
import { act, create, ReactTestRenderer } from "react-test-renderer";
import {
  MAX_STARTUP_WAIT_MS,
  StartupProvider,
  useStartupStep,
} from "./StartupContext";

const mockSplash = jest.fn();
jest.mock("../components/LaunchSplash/LaunchSplash", () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockSplash(props);
    return null;
  },
}));

const lastSplash = () => mockSplash.mock.calls.at(-1)[0];

interface AppProps {
  session?: boolean;
  navigation?: boolean;
  home?: boolean;
}

const HomeStep = ({ done }: { done: boolean }) => {
  useStartupStep("home", done);
  return null;
};

const App = ({ session = false, navigation = false, home }: AppProps) => {
  useStartupStep("session", session);
  useStartupStep("navigation", navigation);
  return (
    <>
      {home !== undefined && <HomeStep done={home} />}
      <Text>content</Text>
    </>
  );
};

const tree = (props: AppProps) => (
  <StartupProvider>
    <App {...props} />
  </StartupProvider>
);

describe("StartupProvider", () => {
  let renderer: ReactTestRenderer;
  const render = (props: AppProps) =>
    act(() => {
      if (renderer) renderer.update(tree(props));
      else renderer = create(tree(props));
    });

  beforeEach(() => {
    jest.useFakeTimers();
    mockSplash.mockClear();
    renderer = undefined as unknown as ReactTestRenderer;
  });

  afterEach(() => {
    act(() => renderer.unmount());
    jest.useRealTimers();
  });

  it("is ready once the session, navigation and Home have loaded", () => {
    render({ home: false });
    expect(lastSplash()).toMatchObject({ ready: false, progress: 0 });
    render({ session: true, navigation: true, home: false });
    expect(lastSplash().ready).toBe(false);
    expect(lastSplash().progress).toBeCloseTo(2 / 3);
    render({ session: true, navigation: true, home: true });
    expect(lastSplash()).toMatchObject({ ready: true, progress: 1 });
  });

  it("does not wait for Home when a link opens another screen", () => {
    render({ session: true, navigation: true });
    expect(lastSplash().ready).toBe(true);
  });

  it("stops waiting after the maximum", () => {
    render({ home: false });
    act(() => {
      jest.advanceTimersByTime(MAX_STARTUP_WAIT_MS);
    });
    expect(lastSplash().ready).toBe(true);
  });

  it("hides the app from screen readers until the splash has gone", () => {
    render({ session: true, navigation: true });
    const content = () =>
      renderer.root.findAllByProps({ testID: "app-content" })[0].props;
    expect(content().accessibilityElementsHidden).toBe(true);
    act(() => lastSplash().onFinished());
    expect(content().accessibilityElementsHidden).toBe(false);
    expect(content().importantForAccessibility).toBe("auto");
  });
});
