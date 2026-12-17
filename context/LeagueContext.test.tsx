import { useContext, type ReactNode } from "react";
import { renderHook, waitFor, act } from "@testing-library/react-native";
import { notificationTypes } from "@shared";
import type { Game } from "@shared/types";

jest.mock("../services/firebase.config", () => ({ db: {} }));
jest.mock("react-native-fbsdk-next", () => ({
  AppEventsLogger: { logEvent: jest.fn() },
}));

const mockGetDoc = jest.fn();
const mockGetDocs = jest.fn();
const mockUpdateDoc = jest.fn();
const mockRunTransaction = jest.fn();
jest.mock("firebase/firestore", () => ({
  doc: jest.fn((_db, ...path: string[]) => ({ path: path.join("/") })),
  setDoc: jest.fn(),
  collection: jest.fn((_db, ...path: string[]) => ({ __col: path.join("/") })),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  query: jest.fn((...args: unknown[]) => ({ __query: args })),
  orderBy: jest.fn(),
  limit: jest.fn(),
  increment: jest.fn(),
  where: jest.fn(),
  runTransaction: (...args: unknown[]) => mockRunTransaction(...args),
  deleteDoc: jest.fn(),
  onSnapshot: jest.fn(),
  arrayUnion: jest.fn(),
  arrayRemove: jest.fn(),
  writeBatch: jest.fn(),
}));

const mockApproveCompetitionGame = jest.fn();
jest.mock("../helpers/approveCompetitionGame", () => ({
  ...jest.requireActual("../helpers/approveCompetitionGame"),
  approveCompetitionGame: (...args: unknown[]) =>
    mockApproveCompetitionGame(...args),
}));

jest.mock("./UserContext", () => {
  const { createContext } = jest.requireActual("react");
  return { UserContext: createContext({}) };
});

import { LeagueProvider, LeagueContext } from "./LeagueContext";
import { UserContext } from "./UserContext";

const player = (userId: string) => ({ userId });

const singlesGame = (reporter: string): Game =>
  ({
    gameId: "g1",
    reporter,
    team1: { player1: player("a"), player2: null, score: 21 },
    team2: { player1: player("b"), player2: null, score: 15 },
    result: {
      winner: { team: "Team 1", players: ["a"], score: 21 },
      loser: { team: "Team 2", players: ["b"], score: 15 },
    },
    approvalStatus: "Pending",
    numberOfApprovals: 0,
    numberOfDeclines: 0,
    approvers: [],
  }) as unknown as Game;

const doublesGame = (reporter: string): Game =>
  ({
    ...singlesGame(reporter),
    team1: { player1: player("a"), player2: player("a2"), score: 21 },
    team2: { player1: player("b"), player2: player("b2"), score: 15 },
    result: {
      winner: { team: "Team 1", players: ["a", "a2"], score: 21 },
      loser: { team: "Team 2", players: ["b", "b2"], score: 15 },
    },
  }) as unknown as Game;

const leagueDoc = (game: Game, approvalLimit = 2) => ({
  leagueName: "Test League",
  approvalLimit,
  games: [game],
});

const tournamentDoc = (game: Game, approvalLimit = 2) => ({
  tournamentName: "Test Tournament",
  approvalLimit,
  fixtures: [{ round: 1, games: [game] }],
});

const mockTransactionUpdate = jest.fn();
const sendNotification = jest.fn();
const readNotification = jest.fn();

const wrapper = ({ children }: { children: ReactNode }) => (
  <UserContext.Provider
    value={
      {
        sendNotification,
        sendPushNotification: jest.fn(),
        readNotification,
        getUserById: async (userId: string) => ({ userId, username: userId }),
        currentUser: { userId: "viewer" },
      } as never
    }
  >
    <LeagueProvider>{children}</LeagueProvider>
  </UserContext.Provider>
);

const renderLeague = async () => {
  const hook = renderHook(() => useContext(LeagueContext), { wrapper });
  await waitFor(() => expect(mockGetDocs).toHaveBeenCalled());
  await act(async () => {});
  return hook.result;
};

const respondWith = (data: object) => {
  const snap = { exists: () => true, data: () => data };
  mockGetDoc.mockResolvedValue(snap);
  mockRunTransaction.mockImplementation(async (_db, fn) =>
    fn({
      get: jest.fn().mockResolvedValue(snap),
      update: mockTransactionUpdate,
      set: jest.fn(),
    }),
  );
};

const wroteApproval = (kind: "league" | "tournament") =>
  kind === "league"
    ? mockUpdateDoc.mock.calls.length > 0
    : mockRunTransaction.mock.calls.length > 0;

const declineAs = (
  result: Awaited<ReturnType<typeof renderLeague>>,
  userId: string,
  kind: "league" | "tournament",
) =>
  result.current.declineGame({
    gameId: "g1",
    competitionId: "c1",
    userId,
    senderId: "reporter",
    notificationId: "n1",
    notificationType:
      kind === "league"
        ? notificationTypes.ACTION.ADD_GAME.LEAGUE
        : notificationTypes.ACTION.ADD_GAME.TOURNAMENT,
  });

const approveAs = (
  result: Awaited<ReturnType<typeof renderLeague>>,
  userId: string,
  kind: "league" | "tournament",
) =>
  result.current.approveGame({
    gameId: "g1",
    competitionId: "c1",
    userId,
    senderId: "reporter",
    notificationId: "n1",
    notificationType:
      kind === "league"
        ? notificationTypes.ACTION.ADD_GAME.LEAGUE
        : notificationTypes.ACTION.ADD_GAME.TOURNAMENT,
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockGetDocs.mockResolvedValue({ docs: [] });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
});

describe("approveGame", () => {
  it.each(["league", "tournament"] as const)(
    "approves a %s game through approveCompetitionGame and tells the reporter",
    async (kind) => {
      mockApproveCompetitionGame.mockResolvedValue({
        status: "approved",
        fullyApproved: true,
        competitionName: "Test",
        approverUsername: "b",
      });
      const result = await renderLeague();

      await approveAs(result, "b", kind);

      expect(mockApproveCompetitionGame).toHaveBeenCalledWith({
        isLeague: kind === "league",
        competitionId: "c1",
        gameId: "g1",
        approverId: "b",
      });
      expect(sendNotification).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["not-opponent", "already-approved", "not-pending"])(
    "tells nobody when the approval is refused (%s)",
    async (status) => {
      mockApproveCompetitionGame.mockResolvedValue({ status });
      const result = await renderLeague();

      await approveAs(result, "a", "league");

      expect(sendNotification).not.toHaveBeenCalled();
    },
  );
});

describe.each([
  ["league", leagueDoc],
  ["tournament", tournamentDoc],
] as const)("declineGame (%s)", (kind, makeDoc) => {
  it.each(["a", "a2", "stranger"])(
    "does not let %s decline a doubles game reported by a",
    async (userId) => {
      respondWith(makeDoc(doublesGame("a")));
      const result = await renderLeague();

      await declineAs(result, userId, kind);

      expect(sendNotification).not.toHaveBeenCalled();
      expect(wroteApproval(kind)).toBe(false);
    },
  );

  it.each(["b", "b2"])(
    "lets the opposing player %s decline",
    async (userId) => {
      respondWith(makeDoc(doublesGame("a")));
      const result = await renderLeague();

      await declineAs(result, userId, kind);

      expect(wroteApproval(kind)).toBe(true);
    },
  );
});

describe("getCourts", () => {
  it("uses the document id even when the stored court has an empty courtId", async () => {
    const result = await renderLeague();
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: "real-court-id",
          data: () => ({ courtId: "", courtName: "Submitted Court" }),
        },
        {
          id: "other-court-id",
          data: () => ({ courtName: "Website Court" }),
        },
      ],
    });

    const courts = await result.current.getCourts();

    expect(courts.map((court) => court.courtId)).toEqual([
      "real-court-id",
      "other-court-id",
    ]);
    expect(courts[0].courtName).toBe("Submitted Court");
  });

  it("returns the same getCourts function across re-renders", async () => {
    const hook = renderHook(() => useContext(LeagueContext), { wrapper });
    await waitFor(() => expect(mockGetDocs).toHaveBeenCalled());
    await act(async () => {});
    const first = hook.result.current.getCourts;

    hook.rerender({});
    hook.rerender({});

    expect(hook.result.current.getCourts).toBe(first);
  });
});
