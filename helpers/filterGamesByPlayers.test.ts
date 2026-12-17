import { filterGamesByPlayers } from "./filterGamesByPlayers";

const player = (firstName: string, lastName: string, username: string) => ({
  userId: username,
  firstName,
  lastName,
  username,
});

const mohsin = player("Mohsin", "Miah", "momiah");
const yasin = player("Yasin", "Khan", "yaskhan");
const sara = player("Sara", "Ali", "sara1");
const omar = player("Omar", "Shah", "oshah");

const singles = (id: string, a: typeof mohsin, b: typeof mohsin) => ({
  id,
  team1: { player1: a, player2: null },
  team2: { player1: b, player2: null },
});

const doubles = (
  id: string,
  [a, b]: (typeof mohsin)[],
  [c, d]: (typeof mohsin)[],
) => ({
  id,
  team1: { player1: a, player2: b },
  team2: { player1: c, player2: d },
});

const games = [
  singles("mohsin-v-yasin", mohsin, yasin),
  singles("mohsin-v-sara", mohsin, sara),
  doubles("mohsin-yasin-v-sara-omar", [mohsin, yasin], [sara, omar]),
  doubles("mohsin-sara-v-yasin-omar", [mohsin, sara], [yasin, omar]),
  doubles("sara-omar-v-yasin-mohsin", [sara, omar], [yasin, mohsin]),
  singles("sara-v-omar", sara, omar),
];

const ids = (searches: string[]) =>
  filterGamesByPlayers(games, searches).map((g) => g.id);

describe("filterGamesByPlayers", () => {
  it("returns every game when no player is searched", () => {
    expect(ids([])).toHaveLength(games.length);
    expect(ids(["", "  "])).toHaveLength(games.length);
  });

  it("finds every game a player is in, ignoring case and spacing", () => {
    expect(ids(["  mOhSiN "])).toEqual([
      "mohsin-v-yasin",
      "mohsin-v-sara",
      "mohsin-yasin-v-sara-omar",
      "mohsin-sara-v-yasin-omar",
      "sara-omar-v-yasin-mohsin",
    ]);
  });

  it("matches full names, last names and usernames", () => {
    expect(ids(["mohsin miah"])).toHaveLength(5);
    expect(ids(["khan"])).toEqual(ids(["yasin"]));
    expect(ids(["oshah"])).toEqual(ids(["omar"]));
  });

  it("narrows to games with both players, as partners or opponents", () => {
    expect(ids(["Mohsin", "Yasin"])).toEqual([
      "mohsin-v-yasin",
      "mohsin-yasin-v-sara-omar",
      "mohsin-sara-v-yasin-omar",
      "sara-omar-v-yasin-mohsin",
    ]);
  });

  it("needs a different player for each search", () => {
    expect(ids(["Mohsin", "Mohsin"])).toEqual([]);
    expect(ids(["sara", "sara1"])).toEqual([]);
    expect(ids(["in", "in"])).toEqual([
      "mohsin-v-yasin",
      "mohsin-yasin-v-sara-omar",
      "mohsin-sara-v-yasin-omar",
      "sara-omar-v-yasin-mohsin",
    ]);
  });

  it("skips empty slots such as knockout shell games", () => {
    const shell = {
      id: "shell",
      team1: { player1: null, player2: null },
      team2: { player1: mohsin, player2: null },
    };
    expect(
      filterGamesByPlayers([shell], ["mohsin"]).map((g) => g.id),
    ).toEqual(["shell"]);
    expect(filterGamesByPlayers([shell], ["mohsin", "yasin"])).toEqual([]);
  });
});
