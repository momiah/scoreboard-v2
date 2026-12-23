import { Country } from "country-state-city";
import { isLadderSeasonStarted } from "@shared/helpers";
import type {
  GenderType,
  Ladder,
  LadderPreRegistration,
  LadderType,
} from "@shared/types";

export const LADDER_LIST_STATUS = {
  FILLING_UP: "fillingUp",
  IN_SEASON: "inSeason",
} as const;

export type LadderListStatus =
  (typeof LADDER_LIST_STATUS)[keyof typeof LADDER_LIST_STATUS];

export const LADDER_LIST_STATUS_LABELS: Record<LadderListStatus, string> = {
  [LADDER_LIST_STATUS.FILLING_UP]: "Filling up",
  [LADDER_LIST_STATUS.IN_SEASON]: "In season",
};

export interface LadderListFilters {
  status: LadderListStatus | null;
  countryCode: string | null;
  city: string | null;
  ladderType: LadderType | null;
  genderType: GenderType | null;
}

export const EMPTY_LADDER_LIST_FILTERS: LadderListFilters = {
  status: null,
  countryCode: null,
  city: null,
  ladderType: null,
  genderType: null,
};

export type LadderListItem = Ladder | LadderPreRegistration;

const isPreRegistration = (
  item: LadderListItem,
): item is LadderPreRegistration => "preRegistrationId" in item;

/**
 * In season once the season has started (fill-up ladders when they reach
 * their target, dated and paid ladders on their start date). Everything before
 * that, pre-registrations included, is still filling up.
 */
export const getLadderListStatus = (item: LadderListItem): LadderListStatus =>
  !isPreRegistration(item) && isLadderSeasonStarted(item)
    ? LADDER_LIST_STATUS.IN_SEASON
    : LADDER_LIST_STATUS.FILLING_UP;

export const matchesLadderListFilters = (
  item: LadderListItem,
  filters: LadderListFilters,
): boolean =>
  (!filters.status || getLadderListStatus(item) === filters.status) &&
  (!filters.countryCode || item.countryCode === filters.countryCode) &&
  (!filters.city || item.city === filters.city) &&
  (!filters.ladderType || item.ladderType === filters.ladderType) &&
  (!filters.genderType || item.genderType === filters.genderType);

export const filterLadderList = <T extends LadderListItem>(
  items: T[],
  filters: LadderListFilters,
): T[] => items.filter((item) => matchesLadderListFilters(item, filters));

export const countActiveLadderListFilters = (
  filters: LadderListFilters,
): number =>
  [
    filters.status,
    filters.countryCode,
    filters.ladderType,
    filters.genderType,
  ].filter(Boolean).length;

export interface LadderLocationOption {
  key: string;
  value: string;
}

export const getCountryName = (countryCode: string): string =>
  Country.getCountryByCode(countryCode)?.name ?? countryCode;

const byValue = (a: LadderLocationOption, b: LadderLocationOption) =>
  a.value.localeCompare(b.value);

/** The countries that have a ladder or pre-registration, by name. */
export const getLadderCountryOptions = (
  items: LadderListItem[],
): LadderLocationOption[] =>
  Array.from(
    new Set(items.map((item) => item.countryCode).filter(Boolean)),
  )
    .map((code) => ({ key: code, value: getCountryName(code) }))
    .sort(byValue);

/** The cities in one country that have a ladder or pre-registration, by name. */
export const getLadderCityOptions = (
  items: LadderListItem[],
  countryCode: string | null,
): LadderLocationOption[] =>
  countryCode
    ? Array.from(
        new Set(
          items
            .filter((item) => item.countryCode === countryCode)
            .map((item) => item.city)
            .filter((city): city is string => !!city),
        ),
      )
        .map((city) => ({ key: city, value: city }))
        .sort(byValue)
    : [];

/** "United Kingdom · London", or the country alone when every city is allowed. */
export const getLadderLocationLabel = (
  filters: Pick<LadderListFilters, "countryCode" | "city">,
): string | null =>
  filters.countryCode
    ? [getCountryName(filters.countryCode), filters.city]
        .filter(Boolean)
        .join(" · ")
    : null;
