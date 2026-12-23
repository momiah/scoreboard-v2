import {
  GENDER_TYPE,
  LADDER_MIN_ENTRANTS_TO_START,
  LADDER_PRE_REGISTRATION_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
} from "@shared";
import type { Ladder, LadderPreRegistration } from "@shared/types";
import {
  EMPTY_LADDER_LIST_FILTERS,
  LADDER_LIST_STATUS,
  countActiveLadderListFilters,
  filterLadderList,
  getLadderCityOptions,
  getLadderCountryOptions,
  getLadderListStatus,
  getLadderLocationLabel,
} from "./ladderListFilters";

const ladder = (overrides: Partial<Ladder>): Ladder =>
  ({
    ladderId: "ladder",
    name: "Ladder",
    city: "Copenhagen",
    countryCode: "DK",
    ladderType: LADDER_TYPE.SINGLES,
    genderType: GENDER_TYPE.MENS,
    status: LADDER_STATUS.REGISTRATION_OPEN,
    entryFee: 0,
    startAtEntrants: 512,
    ...overrides,
  }) as Ladder;

const preRegistration = (
  overrides: Partial<LadderPreRegistration>,
): LadderPreRegistration =>
  ({
    preRegistrationId: "pre",
    name: "Pre-registration",
    city: "Berlin",
    countryCode: "DE",
    ladderType: LADDER_TYPE.DOUBLES,
    genderType: GENDER_TYPE.MIXED,
    status: LADDER_PRE_REGISTRATION_STATUS.OPEN,
    entryFee: 0,
    ...overrides,
  }) as LadderPreRegistration;

describe("getLadderListStatus", () => {
  it("puts a fill-up ladder waiting for entrants in Filling up", () => {
    expect(getLadderListStatus(ladder({}))).toBe(LADDER_LIST_STATUS.FILLING_UP);
  });

  it("moves a fill-up ladder to In season once its season starts", () => {
    expect(
      getLadderListStatus(
        ladder({
          startAtEntrants: LADDER_MIN_ENTRANTS_TO_START,
          seasonStartedAt: new Date(),
        }),
      ),
    ).toBe(LADDER_LIST_STATUS.IN_SEASON);
  });

  it("keeps paid and dated ladders in Filling up until their start date passes", () => {
    const paid = ladder({
      entryFee: 10,
      startAtEntrants: undefined,
      seasonStartsAt: new Date(Date.now() + 86400000),
    });
    expect(getLadderListStatus(paid)).toBe(LADDER_LIST_STATUS.FILLING_UP);
    expect(getLadderListStatus({ ...paid, seasonStartedAt: new Date() })).toBe(
      LADDER_LIST_STATUS.IN_SEASON,
    );
  });

  it("counts registration closed and playoffs as In season", () => {
    expect(
      getLadderListStatus(ladder({ status: LADDER_STATUS.REGISTRATION_CLOSED })),
    ).toBe(LADDER_LIST_STATUS.IN_SEASON);
    expect(getLadderListStatus(ladder({ status: LADDER_STATUS.PLAYOFFS }))).toBe(
      LADDER_LIST_STATUS.IN_SEASON,
    );
  });

  it("puts pre-registrations in Filling up", () => {
    expect(getLadderListStatus(preRegistration({}))).toBe(
      LADDER_LIST_STATUS.FILLING_UP,
    );
  });
});

describe("filterLadderList", () => {
  const copenhagenSingles = ladder({ ladderId: "cph-singles" });
  const copenhagenDoubles = ladder({
    ladderId: "cph-doubles",
    ladderType: LADDER_TYPE.DOUBLES,
    seasonStartedAt: new Date(),
  });
  const londonWomens = ladder({
    ladderId: "ldn-womens",
    city: "London",
    countryCode: "GB",
    genderType: GENDER_TYPE.WOMENS,
  });
  const birminghamMens = ladder({
    ladderId: "bham-mens",
    city: "Birmingham",
    countryCode: "GB",
  });
  const berlin = preRegistration({});
  const items = [
    copenhagenSingles,
    copenhagenDoubles,
    londonWomens,
    birminghamMens,
    berlin,
  ];

  it("returns everything with no filters", () => {
    expect(filterLadderList(items, EMPTY_LADDER_LIST_FILTERS)).toEqual(items);
  });

  it("filters by each field on its own", () => {
    const only = (filters: Partial<typeof EMPTY_LADDER_LIST_FILTERS>) =>
      filterLadderList(items, { ...EMPTY_LADDER_LIST_FILTERS, ...filters });
    expect(only({ status: LADDER_LIST_STATUS.IN_SEASON })).toEqual([
      copenhagenDoubles,
    ]);
    expect(only({ countryCode: "GB" })).toEqual([londonWomens, birminghamMens]);
    expect(only({ countryCode: "GB", city: "London" })).toEqual([londonWomens]);
    expect(only({ ladderType: LADDER_TYPE.DOUBLES })).toEqual([
      copenhagenDoubles,
      berlin,
    ]);
    expect(only({ genderType: GENDER_TYPE.MIXED })).toEqual([berlin]);
  });

  it("combines filters, and returns nothing when no ladder matches them all", () => {
    expect(
      filterLadderList(items, {
        ...EMPTY_LADDER_LIST_FILTERS,
        status: LADDER_LIST_STATUS.FILLING_UP,
        countryCode: "DK",
        ladderType: LADDER_TYPE.SINGLES,
        genderType: GENDER_TYPE.MENS,
      }),
    ).toEqual([copenhagenSingles]);
    expect(
      filterLadderList(items, {
        ...EMPTY_LADDER_LIST_FILTERS,
        status: LADDER_LIST_STATUS.IN_SEASON,
        countryCode: "GB",
      }),
    ).toEqual([]);
  });

  it("builds location options from the ladders that exist", () => {
    expect(getLadderCountryOptions(items)).toEqual([
      { key: "DK", value: "Denmark" },
      { key: "DE", value: "Germany" },
      { key: "GB", value: "United Kingdom" },
    ]);
    expect(getLadderCityOptions(items, "GB")).toEqual([
      { key: "Birmingham", value: "Birmingham" },
      { key: "London", value: "London" },
    ]);
    expect(getLadderCityOptions(items, null)).toEqual([]);
  });

  it("labels the location and counts active filters", () => {
    expect(getLadderLocationLabel({ countryCode: "GB", city: "London" })).toBe(
      "United Kingdom · London",
    );
    expect(getLadderLocationLabel({ countryCode: "GB", city: null })).toBe(
      "United Kingdom",
    );
    expect(getLadderLocationLabel({ countryCode: null, city: null })).toBeNull();
    expect(
      countActiveLadderListFilters({
        ...EMPTY_LADDER_LIST_FILTERS,
        status: LADDER_LIST_STATUS.IN_SEASON,
        countryCode: "GB",
        city: "London",
      }),
    ).toBe(2);
  });
});
