import {
  LADDER_PLAYOFF_MATCH_AUTO_ACCEPT_HOURS,
  canDeclineLadderPlayoffMatch,
} from "@shared/helpers";
import type { LadderMatch } from "@shared/types";
import { formatMatchSlot } from "../hooks/useLadderMatchChanges";

type LabelledMatch = Pick<
  LadderMatch,
  "playoffLeg" | "court" | "matchDate" | "matchTime"
>;

const AUTO_ACCEPT_NOTICE = `It's accepted automatically if you don't reply within ${LADDER_PLAYOFF_MATCH_AUTO_ACCEPT_HOURS} hours.`;

export const playoffMatchLabel = (match: LabelledMatch): string =>
  `playoff match ${match.playoffLeg ?? ""} at ${match.court?.courtName ?? "your court"}, ${formatMatchSlot(match)}`;

/** The catalogue key and vars of every notification the playoff match scheduling sends, in one place. */
export const playoffMatchMessages = {
  arranged: (
    name: string,
    match: LabelledMatch &
      Pick<
        LadderMatch,
        "matchStatus" | "playoffTieId" | "scheduleDeclines" | "playNow"
      >,
  ) => ({
    key: "ladderPlayoffs.matchArranged" as const,
    vars: {
      name,
      match: playoffMatchLabel(match),
      answerPrompt: canDeclineLadderPlayoffMatch(match)
        ? "Open it to accept or decline."
        : "Open it to accept.",
      autoAcceptNotice: AUTO_ACCEPT_NOTICE,
    },
  }),
  arrangedByPartner: (name: string, match: LabelledMatch) => ({
    key: "ladderPlayoffs.matchArrangedByPartner" as const,
    vars: { name, match: playoffMatchLabel(match) },
  }),
  accepted: (name: string, match: LabelledMatch) => ({
    key: "ladderPlayoffs.matchAccepted" as const,
    vars: { name, match: playoffMatchLabel(match) },
  }),
  declined: (name: string, match: LabelledMatch) => ({
    key: "ladderPlayoffs.matchDeclined" as const,
    vars: { name, match: playoffMatchLabel(match) },
  }),
  answeredByPartner: (name: string, match: LabelledMatch, accept: boolean) => ({
    key: "ladderPlayoffs.matchAnsweredByPartner" as const,
    vars: {
      name,
      answer: accept ? "accepted" : "declined",
      match: playoffMatchLabel(match),
    },
  }),
  playNowOffer: (name: string, courtName: string | undefined) => ({
    key: "ladderPlayoffs.playNowOffer" as const,
    vars: { name, court: courtName ?? "your court" },
  }),
  playNowOfferByPartner: (name: string, courtName: string | undefined) => ({
    key: "ladderPlayoffs.playNowOfferByPartner" as const,
    vars: { name, court: courtName ?? "your court" },
  }),
};
