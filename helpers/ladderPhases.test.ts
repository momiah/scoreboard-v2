import { LADDER_SEASON_PHASE, LADDER_STATUS, deriveLadderDates } from "@shared";
import type { Ladder } from "@shared/types";
import moment from "moment";
import {
  formatPhaseRange,
  formatSeasonStart,
  getLadderPhases,
  timeLeftToSeasonStart,
} from "./ladderPhases";

const registrationOpensAt = new Date(2026, 10, 1, 9, 0);
const dates = deriveLadderDates(registrationOpensAt);
const ladder = {
  registrationOpensAt,
  ...dates,
  status: LADDER_STATUS.REGISTRATION_OPEN,
  ladderType: "Singles",
  maxPlayers: 2048,
  entryFee: 0,
} as unknown as Ladder;

const phaseFor = (target: Ladder, key: string) =>
  getLadderPhases(target).find((p) => p.key === key);

const windowFor = (target: Ladder, key: string) => {
  const phase = phaseFor(target, key);
  return [phase?.start?.toDate() ?? null, phase?.end?.toDate() ?? null];
};

describe("getLadderPhases", () => {
  it("follows the How to Play season phases", () => {
    expect(getLadderPhases(ladder).map((phase) => phase.key)).toEqual([
      LADDER_SEASON_PHASE.REGISTRATION_OPEN,
      LADDER_SEASON_PHASE.SEASON_STARTS,
      LADDER_SEASON_PHASE.REGISTRATION_CLOSED,
      LADDER_SEASON_PHASE.PLAYOFFS,
      LADDER_SEASON_PHASE.COMPLETED,
    ]);
  });

  it("runs registration open up to the season start", () => {
    expect(windowFor(ladder, LADDER_SEASON_PHASE.REGISTRATION_OPEN)).toEqual([
      registrationOpensAt,
      dates.seasonStartsAt,
    ]);
  });

  it("runs play from the season start until registration closes", () => {
    expect(windowFor(ladder, LADDER_SEASON_PHASE.SEASON_STARTS)).toEqual([
      dates.seasonStartsAt,
      dates.registrationClosesAt,
    ]);
  });

  it("dates play from when the season really started", () => {
    const seasonStartedAt = new Date(2026, 10, 15, 9, 0);
    const started = { ...ladder, seasonStartedAt } as Ladder;
    expect(windowFor(started, LADDER_SEASON_PHASE.SEASON_STARTS)[0]).toEqual(
      seasonStartedAt,
    );
  });

  it("runs registration closed from registration close to playoffs", () => {
    expect(windowFor(ladder, LADDER_SEASON_PHASE.REGISTRATION_CLOSED)).toEqual([
      dates.registrationClosesAt,
      dates.playoffStartsAt,
    ]);
  });

  it("ends the playoffs when they complete", () => {
    const playoffsCompletedAt = new Date(2027, 2, 20);
    const completed = { ...ladder, playoffsCompletedAt } as Ladder;
    expect(windowFor(completed, LADDER_SEASON_PHASE.PLAYOFFS)).toEqual([
      dates.playoffStartsAt,
      playoffsCompletedAt,
    ]);
    expect(windowFor(completed, LADDER_SEASON_PHASE.COMPLETED)).toEqual([
      playoffsCompletedAt,
      null,
    ]);
  });

  it("marks registration open active before the season starts", () => {
    expect(getLadderPhases(ladder).map((phase) => phase.state)).toEqual([
      "active",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
  });

  it("marks play active once the season has started", () => {
    const started = { ...ladder, seasonStartedAt: new Date() } as Ladder;
    expect(getLadderPhases(started).map((phase) => phase.state)).toEqual([
      "completed",
      "active",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
  });

  it("marks registration closed active after registration closes", () => {
    const closed = {
      ...ladder,
      status: LADDER_STATUS.REGISTRATION_CLOSED,
    } as Ladder;
    expect(phaseFor(closed, LADDER_SEASON_PHASE.SEASON_STARTS)?.state).toBe(
      "completed",
    );
    expect(
      phaseFor(closed, LADDER_SEASON_PHASE.REGISTRATION_CLOSED)?.state,
    ).toBe("active");
  });

  it("shows the phase length when a phase has no dates", () => {
    expect(
      formatPhaseRange({
        ...phaseFor(ladder, LADDER_SEASON_PHASE.PLAYOFFS)!,
        start: null,
        end: null,
      }),
    ).toBe("7 rounds");
  });
});

describe("season start", () => {
  const seasonStartsAt = new Date(2026, 10, 28, 9, 0);
  const preSeason = { seasonStartsAt } as unknown as Ladder;

  it("counts down to the season start", () => {
    expect(
      timeLeftToSeasonStart(preSeason, moment(new Date(2026, 10, 25, 9, 0))),
    ).toBe("3 days");
    expect(
      timeLeftToSeasonStart(preSeason, moment(new Date(2026, 10, 28, 7, 0))),
    ).toBe("2 hours");
  });

  it("says the season is starting once it is due", () => {
    expect(
      timeLeftToSeasonStart(preSeason, moment(new Date(2026, 10, 28, 9, 5))),
    ).toBe("Starting");
  });

  it("formats the season start day", () => {
    expect(formatSeasonStart(preSeason, moment(new Date(2026, 10, 20)))).toBe(
      "Sat 28 Nov",
    );
    expect(formatSeasonStart(preSeason, moment(new Date(2026, 10, 29)))).toBe(
      "soon",
    );
  });
});

describe("fill-up ladders", () => {
  const fillUp = {
    ...ladder,
    status: LADDER_STATUS.REGISTRATION_OPEN,
    ladderType: "Singles",
    entryFee: 0,
    startAtEntrants: 512,
  } as unknown as Ladder;

  it("leaves the later phases undated until the ladder fills", () => {
    expect(windowFor(fillUp, LADDER_SEASON_PHASE.REGISTRATION_OPEN)).toEqual([
      registrationOpensAt,
      null,
    ]);
    expect(windowFor(fillUp, LADDER_SEASON_PHASE.SEASON_STARTS)).toEqual([
      null,
      null,
    ]);
    expect(windowFor(fillUp, LADDER_SEASON_PHASE.PLAYOFFS)).toEqual([
      null,
      null,
    ]);
    expect(
      formatPhaseRange(
        phaseFor(fillUp, LADDER_SEASON_PHASE.REGISTRATION_OPEN)!,
      ),
    ).toBe("Nov 1 · Until 512 join");
    expect(
      formatPhaseRange(phaseFor(fillUp, LADDER_SEASON_PHASE.SEASON_STARTS)!),
    ).toBe("Day 1 - 60");
  });

  it("uses the real dates once the season has started", () => {
    const started = { ...fillUp, seasonStartedAt: new Date() } as Ladder;
    expect(windowFor(started, LADDER_SEASON_PHASE.REGISTRATION_CLOSED)).toEqual(
      [dates.registrationClosesAt, dates.playoffStartsAt],
    );
  });

  it("says matches open at the start target", () => {
    expect(formatSeasonStart(fillUp)).toBe("at 512 players");
  });
});
