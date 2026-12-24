import React, { useCallback, useEffect, useRef } from "react";
import {
  Image,
  ImageSourcePropType,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  SharedValue,
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  SplashCrescentDark,
  SplashCrescentLight,
  SplashFlareDark,
  SplashFlareLight,
  SplashGlowDark,
  SplashGlowLight,
  SplashWordmark,
} from "../../assets";
import {
  clamp01,
  getExit,
  getExitEnd,
  getFlareOpacity,
  getGlowOpacity,
  getSpin,
  getSpread,
  getWordOpacity,
  isSettled,
  mix,
  nextSettling,
  SPIN_SECONDS,
} from "./splashTimeline";


// Pixel positions inside assets/court-champ-logo.png. The native launch image,
// assets/splash/launch-mark.png, is the same canvas with the enlarged mark
// where the spin starts, so change LOGO_FILL, MARK_ZOOM or MARK_RISE and it
// together.
const LOGO = { width: 1890, height: 1417 };
const MARK = { x: 371, y: 707 };
const WORD = { x: 640, y: 460, width: 1120, height: 500 };
const CRESCENT_SIZE = 640;
const GLOW_SIZE = 1120;

const LOGO_FILL = 0.62;
const MARK_ZOOM = 1.45;
const MARK_RISE = 0.056;
const TRAIL_LENGTH = 7;
const TRAIL_LAG_SECONDS = 0.034;
const TRAIL_OPACITY = 0.42;
const MAX_FRAME_SECONDS = 0.05;
const IMAGES_TO_LOAD = 3;
const IMAGE_LOAD_TIMEOUT_MS = 500;

interface Clock {
  time: SharedValue<number>;
  lockTime: SharedValue<number | null>;
  still: boolean;
}

interface LayerProps extends Clock {
  kind: "crescent" | "trail" | "glow" | "flare";
  source: ImageSourcePropType;
  direction: 1 | -1;
  scale: number;
  trailIndex?: number;
  onLoadEnd?: () => void;
}

const Layer = ({
  kind,
  source,
  direction,
  scale,
  trailIndex = 0,
  onLoadEnd,
  time,
  lockTime,
  still,
}: LayerProps) => {
  const size =
    (kind === "glow" || kind === "flare" ? GLOW_SIZE : CRESCENT_SIZE) * scale;

  const animatedStyle = useAnimatedStyle(() => {
    if (still) {
      return {
        opacity: kind === "crescent" ? 1 : 0,
        transform: [{ rotate: "0deg" }],
      };
    }
    const lag = kind === "trail" ? (trailIndex + 1) * TRAIL_LAG_SECONDS : 0;
    const { degrees } = getSpin(time.value - lag, lockTime.value);
    let opacity = 1;
    if (kind === "glow") opacity = getGlowOpacity(time.value, lockTime.value);
    if (kind === "flare") {
      opacity = getFlareOpacity(time.value, lockTime.value);
    }
    if (kind === "trail") {
      const { speed } = getSpin(time.value, lockTime.value);
      opacity = speed * TRAIL_OPACITY * (1 - trailIndex / TRAIL_LENGTH);
    }
    return { opacity, transform: [{ rotate: `${direction * degrees}deg` }] };
  });

  return (
    <Animated.Image
      source={source}
      fadeDuration={0}
      onLoadEnd={onLoadEnd}
      style={[
        styles.layer,
        {
          width: size,
          height: size,
          left: MARK.x * scale - size / 2,
          top: MARK.y * scale - size / 2,
        },
        animatedStyle,
      ]}
    />
  );
};

interface LaunchSplashProps {
  progress: number;
  ready: boolean;
  onFinished: () => void;
}

const LaunchSplash = ({ progress, ready, onFinished }: LaunchSplashProps) => {
  const { width, height } = useWindowDimensions();
  const scale =
    LOGO_FILL * Math.min(width / LOGO.width, height / LOGO.height);
  const logoWidth = LOGO.width * scale;
  const logoHeight = LOGO.height * scale;
  const barWidth = logoWidth * 0.46;

  const still = useReducedMotion();
  const time = useSharedValue(0);
  const lockTime = useSharedValue<number | null>(null);
  const started = useSharedValue(false);
  const appReady = useSharedValue(false);
  const settling = useSharedValue({ waited: 0, smooth: 0 });
  const finished = useSharedValue(false);
  const fill = useSharedValue(0);
  const loadedImages = useRef(0);

  const handleImageLoaded = useCallback(() => {
    loadedImages.current += 1;
    if (loadedImages.current >= IMAGES_TO_LOAD) started.value = true;
  }, [started]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      started.value = true;
    }, IMAGE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [started]);

  useEffect(() => {
    appReady.value = ready;
    fill.value = ready
      ? withTiming(1, { duration: 500 })
      : withSequence(
          withTiming(Math.max(fill.value, progress), { duration: 400 }),
          withTiming(mix(progress, 1, 0.4), { duration: 5000 }),
        );
  }, [ready, progress, appReady, fill]);

  useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!started.value || finished.value) return;
    const frameSeconds = (timeSincePreviousFrame ?? 0) / 1000;
    time.value += Math.min(MAX_FRAME_SECONDS, frameSeconds);
    if (appReady.value && lockTime.value === null) {
      settling.value = nextSettling(settling.value, frameSeconds);
      if (isSettled(settling.value)) lockTime.value = time.value + SPIN_SECONDS;
    }
    if (lockTime.value !== null && time.value >= getExitEnd(lockTime.value)) {
      finished.value = true;
      runOnJS(onFinished)();
    }
  });

  const screenStyle = useAnimatedStyle(() => {
    const exit = getExit(time.value, lockTime.value);
    return {
      opacity: 1 - exit,
      transform: [{ scale: still ? 1 : 1 + 0.08 * exit }],
    };
  });

  const logoStyle = useAnimatedStyle(() => {
    const spread = still ? 0 : getSpread(time.value, lockTime.value);
    const zoom = mix(1, MARK_ZOOM, spread);
    const markX = (MARK.x - LOGO.width / 2) * scale;
    const markY = (MARK.y - LOGO.height / 2) * scale;
    return {
      transform: [
        { translateX: mix(markX, 0, spread) - markX * zoom },
        {
          translateY: mix(markY, -MARK_RISE * logoWidth, spread) - markY * zoom,
        },
        { scale: zoom },
      ],
    };
  });

  const wordStyle = useAnimatedStyle(() => ({
    opacity: still ? 1 : getWordOpacity(time.value, lockTime.value),
  }));

  const trackStyle = useAnimatedStyle(() => ({
    opacity: clamp01(time.value / 0.3),
  }));

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (fill.value - 1) * barWidth }],
  }));

  const clock = { time, lockTime, still, scale };
  const trail = still ? [] : Array.from({ length: TRAIL_LENGTH }, (_, i) => i);

  return (
    <Animated.View
      testID="launch-splash"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Court Champs"
      style={[styles.screen, screenStyle]}
    >
      <Animated.View
        style={[{ width: logoWidth, height: logoHeight }, logoStyle]}
      >
        <Layer {...clock} kind="glow" source={SplashGlowLight} direction={-1} />
        <Layer {...clock} kind="glow" source={SplashGlowDark} direction={1} />
        {trail.map((index) => (
          <Layer
            {...clock}
            key={`light-${index}`}
            kind="trail"
            source={SplashCrescentLight}
            direction={-1}
            trailIndex={index}
          />
        ))}
        {trail.map((index) => (
          <Layer
            {...clock}
            key={`dark-${index}`}
            kind="trail"
            source={SplashCrescentDark}
            direction={1}
            trailIndex={index}
          />
        ))}
        <Layer
          {...clock}
          kind="crescent"
          source={SplashCrescentLight}
          direction={-1}
          onLoadEnd={handleImageLoaded}
        />
        <Layer {...clock} kind="flare" source={SplashFlareLight} direction={-1} />
        <Layer
          {...clock}
          kind="crescent"
          source={SplashCrescentDark}
          direction={1}
          onLoadEnd={handleImageLoaded}
        />
        <Layer {...clock} kind="flare" source={SplashFlareDark} direction={1} />
        <Animated.View
          style={[
            styles.layer,
            {
              left: WORD.x * scale,
              top: WORD.y * scale,
              width: WORD.width * scale,
              height: WORD.height * scale,
            },
            wordStyle,
          ]}
        >
          <Image
            source={SplashWordmark}
            fadeDuration={0}
            onLoadEnd={handleImageLoaded}
            style={styles.word}
          />
        </Animated.View>
      </Animated.View>

      <View style={[styles.barRow, { marginTop: logoWidth * 0.43 }]}>
        <Animated.View
          testID="launch-splash-bar"
          style={[styles.track, { width: barWidth }, trackStyle]}
        >
          <Animated.View style={[styles.fill, fillStyle]} />
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#00152B",
  },
  layer: { position: "absolute" },
  word: { width: "100%", height: "100%" },
  barRow: { position: "absolute", top: "50%" },
  track: {
    height: 5,
    borderRadius: 2.5,
    overflow: "hidden",
    backgroundColor: "#17334F",
  },
  fill: { flex: 1, borderRadius: 2.5, backgroundColor: "#00A2FF" },
});

export default LaunchSplash;
