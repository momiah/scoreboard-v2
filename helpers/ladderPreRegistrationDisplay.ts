import {
  PLATFORM_FEE_PERCENT,
  formatCurrency,
  getLadderPlayoffStructure,
  getPlatformFeeFootnote as getSharedPlatformFeeFootnote,
} from "@shared";
import {
  formatLadderPrizePool,
  getFullLadderPrizeTable,
  getLadderEntrantNoun,
  getLadderEntrantsNeededToStart,
  isFillUpLadder,
  getLadderPreRegistrationShareUrl,
  getLadderPrizePoolAtSize,
  isCashLadder,
} from "@shared/helpers";
import type { Ladder, LadderPreRegistrationDetails } from "@shared/types";
import { getCompetitionShareUrl, shareLink } from "./shareLink";

export const LADDER_PRE_REGISTRATION_COLORS = {
  screen: "rgb(3, 16, 31)",
  hero: "#0a2a4a",
  card: "rgba(0, 0, 0, 0.3)",
  rowBorder: "rgb(9, 33, 62)",
  tableHeader: "rgba(0, 162, 255, 0.08)",
  prizeGold: "#ffc800",
  prizeGoldBorder: "rgba(255, 200, 0, 0.35)",
  goldText: "#412402",
  goldTint: "rgba(255, 200, 0, 0.12)",
  blue: "#00A2FF",
  blueBorder: "rgba(0, 162, 255, 0.35)",
  blueTint: "rgba(0, 162, 255, 0.12)",
  muted: "#aaa",
  body: "#c9d6e3",
  success: "#00C853",
  danger: "#FF6B6B",
  successTint: "#0d3b1f",
};

type Details = LadderPreRegistrationDetails;

export const getEntrantNoun = (details: Pick<Details, "ladderType">) =>
  getLadderEntrantNoun(details.ladderType);

export const getPrizePool = getLadderPrizePoolAtSize;
export const formatPrizePool = formatLadderPrizePool;
export { getFullLadderPrizeTable, isCashLadder };

/** The pre-registration Home headlines: the biggest cash pool, or the biggest CP pool when none is cash. */
export const getHeadlinePreRegistration = <T extends Details>(
  preRegistrations: T[],
): T | undefined => {
  const cashOptions = preRegistrations.filter(isCashLadder);
  const hasCash = cashOptions.length > 0;
  return (hasCash ? cashOptions : preRegistrations)
    .slice()
    .sort((a, b) =>
      hasCash
        ? getPrizePool(b).cash - getPrizePool(a).cash
        : getPrizePool(b).xp - getPrizePool(a).xp,
    )[0];
};

export const formatEntryFee = (details: Details) => {
  if (!isCashLadder(details)) return "Free entry";
  const fee = `${formatCurrency(details.entryFee, details.currencyType)}* entry`;
  return getEntrantNoun(details) === "team" ? `${fee} per team` : fee;
};

export const getPlatformFeeRateFootnote = () =>
  `*A ${PLATFORM_FEE_PERCENT} platform fee is added on top of each entry fee. The full entry fee goes into the prize pool.`;

export const getPlatformFeeFootnote = (details: Details) =>
  getSharedPlatformFeeFootnote(details.entryFee, details.currencyType);

export const getLadderSummary = (details: Details) => {
  const noun = getEntrantNoun(details);
  const size = `Up to ${details.maxPlayers.toLocaleString("en-GB")} ${noun}s`;
  if (!isCashLadder(details)) return size;
  const { inTheMoney } = getLadderPlayoffStructure(details.maxPlayers);
  return `${size} · Top ${inTheMoney} ${noun === "team" ? "teams " : ""}win cash`;
};

export const sharePreRegistration = async (
  details: Details & { preRegistrationId: string },
) => {
  const url = getLadderPreRegistrationShareUrl(details.preRegistrationId);
  const prize = `Prize pool up to ${formatPrizePool(details)}`;
  await shareLink(
    `Pre-register with me for ${details.name} on Court Champs 🏸\n${prize}, and it's free to pre-register.`,
    url,
  );
};

/** Invites friends to a live ladder; a fill-up ladder says how many more it needs to start. */
export const shareLadder = async (
  ladder: Pick<
    Ladder,
    "ladderId" | "name" | "ladderType" | "participantCount"
  > &
    Partial<Pick<Ladder, "entryFee" | "startAtEntrants">>,
) => {
  const noun = getLadderEntrantNoun(ladder.ladderType);
  const needed = isFillUpLadder(ladder)
    ? getLadderEntrantsNeededToStart(ladder.participantCount ?? 0, ladder)
    : 0;
  const start =
    needed > 0
      ? `\nIt starts as soon as ${needed} more ${noun}${needed === 1 ? "" : "s"} join.`
      : "";
  await shareLink(
    `Join me in ${ladder.name} on Court Champs 🏸${start}`,
    getCompetitionShareUrl("ladder", ladder.ladderId),
  );
};
