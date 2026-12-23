import {
  SPIN_START,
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

  it("always plays one full turn, then locks on a whole turn", () => {
    expect(getLockTime(0)).toBeCloseTo(SPIN_START + TURN_SECONDS);
    [0.1, 1.5, 1.7, 3, 7.9].forEach((readyTime) => {
      const lockTime = getLockTime(readyTime);
      const turns = (lockTime - SPIN_START) / TURN_SECONDS;
      expect(turns).toBeCloseTo(Math.round(turns));
      expect(lockTime - readyTime).toBeGreaterThanOrEqual(0.25 - 1e-9);
      expect(lockTime - readyTime).toBeLessThan(
        Math.max(SPIN_START + TURN_SECONDS, TURN_SECONDS + 0.25),
      );
    });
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
