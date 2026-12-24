/** All times are in seconds since the splash started moving. */
export const SPIN_START = 0.1;
export const TURN_SECONDS = 1.15;
const SPEED_UP_SECONDS = 0.35;
const SLOW_DOWN_SECONDS = 0.8;
const LOCK_LEAD = 0.45;
const SPREAD_SECONDS = 0.62;
const EXIT_DELAY = 0.8;
const EXIT_SECONDS = 0.4;

export const clamp01 = (value: number) => {
  "worklet";
  return Math.min(1, Math.max(0, value));
};

export const mix = (from: number, to: number, amount: number) => {
  "worklet";
  return from + (to - from) * amount;
};

export const smooth = (value: number) => {
  "worklet";
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
};

/**
 * When the crescents come to rest on a whole turn: the first one that lets them
 * keep full speed until the app is ready, then slow down once.
 */
export const getLockTime = (readyTime: number) => {
  "worklet";
  const rampSeconds = (SPEED_UP_SECONDS + SLOW_DOWN_SECONDS) / 2;
  const turns = Math.ceil(
    (readyTime + SLOW_DOWN_SECONDS - SPIN_START - rampSeconds) / TURN_SECONDS,
  );
  return SPIN_START + rampSeconds + Math.max(1, turns) * TURN_SECONDS;
};

export const getExitEnd = (lockTime: number) => {
  "worklet";
  return lockTime + EXIT_DELAY + EXIT_SECONDS;
};

/**
 * One continuous spin: speed up, hold a steady speed, slow down to the lock.
 * `lockTime` is null until the app is ready. `speed` is 1 at full speed.
 */
export const getSpin = (time: number, lockTime: number | null) => {
  "worklet";
  const spinning = Math.min(time, lockTime ?? time) - SPIN_START;
  if (spinning <= 0) return { degrees: 0, speed: 0 };
  const speedUp = Math.min(1, spinning / SPEED_UP_SECONDS);
  const slowDown =
    lockTime === null
      ? 0
      : clamp01((time - lockTime + SLOW_DOWN_SECONDS) / SLOW_DOWN_SECONDS);
  const fullSpeedSeconds =
    spinning -
    SPEED_UP_SECONDS * (speedUp - speedUp ** 2 / 2) -
    (SLOW_DOWN_SECONDS * slowDown ** 2) / 2;
  return {
    degrees: (360 * fullSpeedSeconds) / TURN_SECONDS,
    speed: speedUp * (1 - slowDown),
  };
};

/** 1 is the enlarged mark in the middle, 0 is the finished logo. */
export const getSpread = (time: number, lockTime: number | null) => {
  "worklet";
  if (lockTime === null) return 1;
  return 1 - smooth((time - lockTime + LOCK_LEAD) / SPREAD_SECONDS);
};

export const getWordOpacity = (time: number, lockTime: number | null) => {
  "worklet";
  if (lockTime === null) return 0;
  return clamp01((time - lockTime - 0.15) / 0.2);
};

export const getGlowOpacity = (time: number, lockTime: number | null) => {
  "worklet";
  const { speed } = getSpin(time, lockTime);
  const flare =
    lockTime === null
      ? 0
      : 0.75 * Math.exp(-(((time - lockTime - 0.18) / 0.16) ** 2));
  return smooth(time / 0.4) * Math.max(0.26 + 0.26 * speed, flare);
};

/** The light on each crescent, gone again once the logo is complete. */
export const getFlareOpacity = (time: number, lockTime: number | null) => {
  "worklet";
  const appear = smooth(time / 0.4);
  if (lockTime === null) return appear;
  return appear * (1 - smooth((time - lockTime - 0.1) / 0.35));
};

export const getExit = (time: number, lockTime: number | null) => {
  "worklet";
  if (lockTime === null) return 0;
  return smooth((time - lockTime - EXIT_DELAY) / EXIT_SECONDS);
};
