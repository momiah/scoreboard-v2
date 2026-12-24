/** All times are in seconds since the splash started moving. */
const SPIN_TURNS = 2;
const TURN_SECONDS = 0.7;
const SPEED_UP_SECONDS = 0.4;
const SLOW_DOWN_SECONDS = 0.8;
export const SPIN_SECONDS =
  SPIN_TURNS * TURN_SECONDS + (SPEED_UP_SECONDS + SLOW_DOWN_SECONDS) / 2;
const SMOOTH_FRAME_SECONDS = 0.04;
const SETTLE_SECONDS = 0.35;
const MAX_SETTLE_SECONDS = 1.5;
const BREATH_SECONDS = 1.8;
const LOCK_LEAD = 0.45;
const SPREAD_SECONDS = 0.62;
const EXIT_DELAY = 0.6;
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

export interface Settling {
  waited: number;
  smooth: number;
}

/**
 * Called on every frame once the app is ready. The app builds its screens on
 * the thread that draws the spin, so the spin waits for a run of smooth frames
 * instead of freezing halfway.
 */
export const nextSettling = (
  settling: Settling,
  frameSeconds: number,
): Settling => {
  "worklet";
  return {
    waited: settling.waited + frameSeconds,
    smooth:
      frameSeconds <= SMOOTH_FRAME_SECONDS ? settling.smooth + frameSeconds : 0,
  };
};

export const isSettled = ({ waited, smooth: smoothSeconds }: Settling) => {
  "worklet";
  return smoothSeconds >= SETTLE_SECONDS || waited >= MAX_SETTLE_SECONDS;
};

export const getExitEnd = (lockTime: number) => {
  "worklet";
  return lockTime + EXIT_DELAY + EXIT_SECONDS;
};

/**
 * One spin: speed up, hold, slow down to rest at `lockTime`, which is null until
 * the spin begins. `speed` is 1 at full speed.
 */
export const getSpin = (time: number, lockTime: number | null) => {
  "worklet";
  if (lockTime === null) return { degrees: 0, speed: 0 };
  const spinning = Math.min(time - lockTime, 0) + SPIN_SECONDS;
  if (spinning <= 0) return { degrees: 0, speed: 0 };
  const speedUp = Math.min(1, spinning / SPEED_UP_SECONDS);
  const slowDown = clamp01(
    (spinning - SPIN_SECONDS + SLOW_DOWN_SECONDS) / SLOW_DOWN_SECONDS,
  );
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
  const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / BREATH_SECONDS);
  const flare =
    lockTime === null
      ? 0
      : 0.75 * Math.exp(-(((time - lockTime - 0.18) / 0.16) ** 2));
  const glow = 0.26 + 0.26 * Math.max(speed, breath * (1 - speed));
  return smooth(time / 0.4) * Math.max(glow, flare);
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
