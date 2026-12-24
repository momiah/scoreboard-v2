import {
  SPIN_SECONDS,
  getExit,
  getExitEnd,
  getFlareOpacity,
  getGlowOpacity,
  getSpin,
  getSpread,
  getWordOpacity,
  isSettled,
  nextSettling,
} from "./splashTimeline";

const settle = (frames: number[]) =>
  frames.reduce(nextSettling, { waited: 0, smooth: 0 });

describe("splashTimeline", () => {
  it("opens on the crescents in the middle, without the name", () => {
    expect(getSpread(0, null)).toBe(1);
    expect(getWordOpacity(0, null)).toBe(0);
    expect(getGlowOpacity(0, null)).toBe(0);
    expect(getExit(0, null)).toBe(0);
  });

  it("holds the crescents still, glowing, while the app loads", () => {
    [0, 1, 7.9].forEach((time) => {
      expect(getSpin(time, null)).toEqual({ degrees: 0, speed: 0 });
      expect(getSpread(time, null)).toBe(1);
      expect(getWordOpacity(time, null)).toBe(0);
    });
    expect(getFlareOpacity(1, null)).toBe(1);
    expect(getGlowOpacity(0.9, null)).toBeGreaterThan(getGlowOpacity(1.8, null));
  });

  it("waits for a run of smooth frames before spinning", () => {
    const smoothFrames = Array(25).fill(1 / 60);
    expect(isSettled(settle(smoothFrames))).toBe(true);
    expect(isSettled(settle([...smoothFrames.slice(5), 0.3]))).toBe(false);
    expect(isSettled(settle([0.3, ...smoothFrames]))).toBe(true);
  });

  it("stops waiting for smooth frames on a phone that never settles", () => {
    expect(isSettled(settle(Array(10).fill(0.1)))).toBe(false);
    expect(isSettled(settle(Array(16).fill(0.1)))).toBe(true);
  });

  it("spins once, without stopping, and rests on a whole turn", () => {
    const lockTime = 4;
    const start = lockTime - SPIN_SECONDS;
    const step = 0.02;
    let previous = getSpin(start, lockTime);
    let slowing = false;
    expect(previous.degrees).toBe(0);
    for (let time = start + step; time < lockTime - step; time += step) {
      const spin = getSpin(time, lockTime);
      expect(spin.degrees).toBeGreaterThan(previous.degrees);
      if (spin.speed < previous.speed) slowing = true;
      if (slowing) expect(spin.speed).toBeLessThan(previous.speed);
      previous = spin;
    }
    const turns = getSpin(lockTime, lockTime).degrees / 360;
    expect(turns).toBeCloseTo(2);
    expect(getSpin(lockTime + 1, lockTime).degrees / 360).toBeCloseTo(2);
  });

  it("reforms a clean logo before fading out", () => {
    const lockTime = 3;
    const beforeExit = lockTime + 0.5;
    expect(getSpread(beforeExit, lockTime)).toBe(0);
    expect(getWordOpacity(beforeExit, lockTime)).toBe(1);
    expect(getFlareOpacity(beforeExit, lockTime)).toBe(0);
    expect(getExit(beforeExit, lockTime)).toBe(0);
    expect(getExit(getExitEnd(lockTime), lockTime)).toBeCloseTo(1);
  });
});
