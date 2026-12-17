import type { Game, Player } from "@shared/types";

type SearchableGame = Pick<Game, "team1" | "team2">;

const gamePlayers = (game: SearchableGame): Player[] =>
  [
    game.team1?.player1,
    game.team1?.player2,
    game.team2?.player1,
    game.team2?.player2,
  ].filter((player): player is Player => !!player);

const normalize = (text: string) =>
  text.toLowerCase().replace(/\s+/g, " ").trim();

export const playerMatchesSearch = (player: Player, search: string) => {
  const query = normalize(search);
  if (!query) return true;
  return [
    `${player.firstName ?? ""} ${player.lastName ?? ""}`,
    player.displayName ?? "",
    player.username ?? "",
  ].some((name) => normalize(name).includes(query));
};

const matchesDistinctPlayers = (
  players: Player[],
  searches: string[],
): boolean => {
  if (searches.length === 0) return true;
  const [search, ...rest] = searches;
  return players.some(
    (player, index) =>
      playerMatchesSearch(player, search) &&
      matchesDistinctPlayers(
        players.filter((_, i) => i !== index),
        rest,
      ),
  );
};

// A game matches when every search names a different player in it, whether
// they played together or against each other.
export const filterGamesByPlayers = <T extends SearchableGame>(
  games: T[],
  searches: string[],
): T[] => {
  const active = searches.map(normalize).filter(Boolean);
  if (active.length === 0) return games;
  return games.filter((game) =>
    matchesDistinctPlayers(gamePlayers(game), active),
  );
};
