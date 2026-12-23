/** All times are in seconds since the splash started moving. */
export const SPIN_START = 0.1;
export const TURN_SECONDS = 1.25;
const LOCK_LEAD = 0.25;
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

/** The first whole turn the crescents can lock on, leaving time to slide back. */
export const getLockTime = (readyTime: number) => {
  "worklet";
  const turns = Math.ceil((readyTime + LOCK_LEAD - SPIN_START) / TURN_SECONDS);
  return SPIN_START + Math.max(1, turns) * TURN_SECONDS;
};

export const getExitEnd = (lockTime: number) => {
  "worklet";
  return lockTime + EXIT_DELAY + EXIT_SECONDS;
};

/** `lockTime` is null until the app is ready. */
export const getSpin = (time: number, lockTime: number | null) => {
  "worklet";
  const spinning = Math.min(time, lockTime ?? time) - SPIN_START;
  if (spinning <= 0) return { degrees: 0, speed: 0 };
  const turns = spinning / TURN_SECONDS;
  const turn = turns - Math.floor(turns);
  return { degrees: 360 * smooth(turn), speed: 4 * turn * (1 - turn) };
};

/** 1 is the enlarged mark in the middle, 0 is the finished logo. */
export const getSpread = (time: number, lockTime: number | null) => {
  "worklet";
  if (lockTime === null) return 1;
  return 1 - smooth((time - lockTime + LOCK_LEAD) / 0.42);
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
