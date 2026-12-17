import moment, { Moment } from "moment";
import type { Ladder } from "@shared/types";
import type { SeasonStartLadder } from "@shared/helpers";
import type { LadderSeasonPhaseKey } from "@shared";
import {
  LADDER_SEASON_PHASE,
  LADDER_STATUS,
  getLadderPlayoffStructure,
  getLadderSeasonPhases,
  getLadderEntrantNoun,
  getLadderEntrantsToStart,
  isFillUpLadder,
  isLadderSeasonStarted,
} from "@shared";

type TimestampLike =
  | Date
  | string
  | number
  | { toDate: () => Date }
  | { seconds: number }
  | null
  | undefined;

export const toMoment = (input: TimestampLike): Moment | null => {
  if (input === null || input === undefined) return null;

  if (typeof (input as { toDate?: () => Date }).toDate === "function") {
    return moment((input as { toDate: () => Date }).toDate());
  }
  if (typeof (input as { seconds?: number }).seconds === "number") {
    return moment(new Date((input as { seconds: number }).seconds * 1000));
  }
  const parsed = moment(input as string | number | Date);
  return parsed.isValid() ? parsed : null;
};

export type LadderPhaseState = "completed" | "active" | "upcoming";

export interface LadderPhase {
  key: LadderSeasonPhaseKey;
  label: string;
  description: string;
  start: Moment | null;
  end: Moment | null;
  /** Shown when the phase has no dates yet, e.g. "Day 1 - 60". */
  length?: string;
  state: LadderPhaseState;
}

export const LADDER_STATUS_TAGS: Record<
  string,
  { label: string; color: string }
> = {
  [LADDER_STATUS.REGISTRATION_OPEN]: {
    label: "Registration Open",
    color: "#FAB234",
  },
  [LADDER_STATUS.REGISTRATION_CLOSED]: {
    label: "Registration Closed",
    color: "#FF9800",
  },
  [LADDER_STATUS.PLAYOFFS]: { label: "Playoffs", color: "#286EFA" },
  [LADDER_STATUS.COMPLETED]: { label: "Completed", color: "#1A6B1A" },
  [LADDER_STATUS.CANCELLED]: { label: "Cancelled", color: "#FF4757" },
};

/** A fill-up ladder's start target, or undefined for a dated ladder. */
export const fillUpStartTarget = (
  ladder:
    Partial<Pick<Ladder, "entryFee" | "startAtEntrants">> | null | undefined,
): number | undefined =>
  isFillUpLadder(ladder) ? getLadderEntrantsToStart(ladder) : undefined;

/** A fill-up ladder that is still waiting for enough entrants. */
export const isFillingUp = (ladder: SeasonStartLadder): boolean =>
  isFillUpLadder(ladder) && !isLadderSeasonStarted(ladder);

const PHASE_ORDER: LadderSeasonPhaseKey[] = [
  LADDER_SEASON_PHASE.REGISTRATION_OPEN,
  LADDER_SEASON_PHASE.SEASON_STARTS,
  LADDER_SEASON_PHASE.REGISTRATION_CLOSED,
  LADDER_SEASON_PHASE.PLAYOFFS,
  LADDER_SEASON_PHASE.COMPLETED,
];

const currentPhase = (ladder: Ladder): LadderSeasonPhaseKey | null => {
  switch (ladder.status) {
    case LADDER_STATUS.REGISTRATION_OPEN:
      return isLadderSeasonStarted(ladder)
        ? LADDER_SEASON_PHASE.SEASON_STARTS
        : LADDER_SEASON_PHASE.REGISTRATION_OPEN;
    case LADDER_STATUS.REGISTRATION_CLOSED:
      return LADDER_SEASON_PHASE.REGISTRATION_CLOSED;
    case LADDER_STATUS.PLAYOFFS:
      return LADDER_SEASON_PHASE.PLAYOFFS;
    case LADDER_STATUS.COMPLETED:
      return LADDER_SEASON_PHASE.COMPLETED;
    default:
      return null;
  }
};

/** The season timeline (the shared How to Play phases) with this ladder's dates. */
export const getLadderPhases = (ladder: Ladder): LadderPhase[] => {
  const fillingUp = isFillingUp(ladder);
  const seasonStart = fillingUp
    ? null
    : (toMoment(ladder.seasonStartedAt) ?? toMoment(ladder.seasonStartsAt));
  const dated = (input: TimestampLike) => (fillingUp ? null : toMoment(input));
  const windows: Record<LadderSeasonPhaseKey, [Moment | null, Moment | null]> =
    {
      [LADDER_SEASON_PHASE.REGISTRATION_OPEN]: [
        toMoment(ladder.registrationOpensAt),
        seasonStart,
      ],
      [LADDER_SEASON_PHASE.SEASON_STARTS]: [
        seasonStart,
        dated(ladder.registrationClosesAt),
      ],
      [LADDER_SEASON_PHASE.REGISTRATION_CLOSED]: [
        dated(ladder.registrationClosesAt),
        dated(ladder.playoffStartsAt),
      ],
      [LADDER_SEASON_PHASE.PLAYOFFS]: [
        dated(ladder.playoffStartsAt),
        toMoment(ladder.playoffsCompletedAt),
      ],
      [LADDER_SEASON_PHASE.COMPLETED]: [
        toMoment(ladder.playoffsCompletedAt),
        null,
      ],
    };
  const current = currentPhase(ladder);
  const currentIndex = current ? PHASE_ORDER.indexOf(current) : -1;

  return getLadderSeasonPhases({
    noun: getLadderEntrantNoun(ladder.ladderType),
    playoffSpots: getLadderPlayoffStructure(ladder.maxPlayers).playoffSpots,
    isPaid: (ladder.entryFee ?? 0) > 0,
    startAtEntrants: fillUpStartTarget(ladder),
  }).map((phase) => {
    const index = PHASE_ORDER.indexOf(phase.key);
    const [start, end] = windows[phase.key];
    return {
      key: phase.key,
      label: phase.label,
      description: phase.text,
      start,
      end,
      length: phase.length,
      state:
        currentIndex < 0 || index > currentIndex
          ? "upcoming"
          : index === currentIndex
            ? "active"
            : "completed",
    };
  });
};

export const formatPhaseRange = (phase: LadderPhase): string => {
  const fmt = "MMM D";
  const start = phase.start?.isValid() ? phase.start.format(fmt) : null;
  const end = phase.end?.isValid() ? phase.end.format(fmt) : null;
  if (start && end) return `${start} – ${end}`;
  if (start) return phase.length ? `${start} · ${phase.length}` : start;
  return phase.length ?? "TBC";
};

const timeLeftUntil = (target: Moment | null, now: Moment): string => {
  if (!target || !target.isValid()) return "TBC";
  if (now.isSameOrAfter(target)) return "Started";

  const days = target.diff(now, "days");
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"}`;

  const hours = target.diff(now, "hours");
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"}`;

  const minutes = Math.max(target.diff(now, "minutes"), 1);
  return `${minutes} min${minutes === 1 ? "" : "s"}`;
};

export const timeLeftToPlayoffs = (
  ladder: Ladder,
  now: Moment = moment(),
): string => timeLeftUntil(toMoment(ladder.playoffStartsAt), now);

/** "3 days" until the season start; "Starting" once due but not yet started. */
export const timeLeftToSeasonStart = (
  ladder: Ladder,
  now: Moment = moment(),
): string => {
  const left = timeLeftUntil(toMoment(ladder.seasonStartsAt), now);
  return left === "Started" ? "Starting" : left;
};

/**
 * "Sat 28 Nov", or "soon" when the season start is due or unknown; "at 512
 * players" for a fill-up ladder.
 */
export const formatSeasonStart = (
  ladder: Ladder,
  now: Moment = moment(),
): string => {
  if (isFillUpLadder(ladder)) {
    return `at ${getLadderEntrantsToStart(ladder)} ${getLadderEntrantNoun(ladder.ladderType)}s`;
  }
  const start = toMoment(ladder.seasonStartsAt);
  return start && start.isAfter(now) ? start.format("ddd D MMM") : "soon";
};
