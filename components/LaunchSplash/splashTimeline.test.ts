import {
  TURN_SECONDS,
  getExit,
  getExitEnd,
  getFlareOpacity,
  getGlowOpacity,
  getLockTime,
  getSpin,
  getSpread,
  getWordOpacity,
} from "./splashTimeline";

describe("splashTimeline", () => {
  it("opens on the crescents in the middle, without the name", () => {
    expect(getSpread(0, null)).toBe(1);
    expect(getWordOpacity(0, null)).toBe(0);
    expect(getSpin(0, null).degrees).toBe(0);
    expect(getGlowOpacity(0, null)).toBe(0);
    expect(getExit(0, null)).toBe(0);
  });

  it("starts spinning within the first moments", () => {
    expect(getSpin(0.4, null).degrees).toBeGreaterThan(0);
  });

  it("lights the crescents while they spin and leaves the logo clean", () => {
    expect(getFlareOpacity(0, null)).toBe(0);
    expect(getFlareOpacity(1, null)).toBe(1);
    expect(getFlareOpacity(3.5, 3)).toBe(0);
    expect(getExit(3.5, 3)).toBe(0);
  });

  it("comes to rest on a whole turn, at least one", () => {
    [0, 0.1, 1.5, 1.7, 3, 7.9].forEach((readyTime) => {
      const lockTime = getLockTime(readyTime);
      const turns = getSpin(lockTime, lockTime).degrees / 360;
      expect(turns).toBeGreaterThan(0.99);
      expect(turns).toBeCloseTo(Math.round(turns));
      expect(getSpin(readyTime, lockTime)).toEqual(getSpin(readyTime, null));
      expect(lockTime - readyTime).toBeLessThan(2 * TURN_SECONDS);
    });
  });

  it("spins in one motion, without stopping between turns", () => {
    const lockTime = getLockTime(4);
    const step = 0.02;
    let previous = getSpin(0.5, lockTime);
    for (let time = 0.5 + step; time < lockTime - step; time += step) {
      const spin = getSpin(time, lockTime);
      expect(spin.degrees).toBeGreaterThan(previous.degrees);
      expect(spin.speed).toBeLessThanOrEqual(previous.speed);
      previous = spin;
    }
    expect(getSpin(4, lockTime).speed).toBe(1);
  });

  it("keeps spinning with the name hidden until the app is ready", () => {
    expect(getSpread(20, null)).toBe(1);
    expect(getWordOpacity(20, null)).toBe(0);
    expect(getExit(20, null)).toBe(0);
  });

  it("reforms the logo before fading out", () => {
    const lockTime = getLockTime(2);
    const beforeExit = lockTime + 0.45;
    expect(getSpin(beforeExit, lockTime).degrees % 360).toBeCloseTo(0);
    expect(getSpread(beforeExit, lockTime)).toBe(0);
    expect(getWordOpacity(beforeExit, lockTime)).toBe(1);
    expect(getExit(beforeExit, lockTime)).toBeCloseTo(0);
    expect(getExit(getExitEnd(lockTime), lockTime)).toBeCloseTo(1);
  });
});
