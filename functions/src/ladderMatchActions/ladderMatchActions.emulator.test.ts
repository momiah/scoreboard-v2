import * as admin from "firebase-admin";
import {
  getLadderCheckInCode,
  getLadderCheckInWindow,
  LADDER_CHECKIN_TOKEN_TTL_SECONDS,
} from "courtchamps-shared/helpers";

const PROJECT_ID = "demo-courtchamps";

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
    "Run these tests with `npm run test:emulator` so the Firestore emulator is running.",
  );
}

if (admin.apps.length === 0) admin.initializeApp({ projectId: PROJECT_ID });

import { runReportLadderGame } from "./reportLadderGame";
import { runApproveLadderGame } from "./approveLadderGame";
import {
  runAddLadderDisputeEvidence,
  runOpenLadderDispute,
  runResolveLadderDispute,
} from "./ladderDisputes";
import { runCheckInLadderMatch, runIssueLadderCheckInToken } from "./ladderCheckIn";
import { runReportLadderNoShow } from "./reportLadderNoShow";
import { signLadderCheckInToken } from "./common";

const db = admin.firestore();
const SECRET = "test-secret";
const NOW = new Date("2026-12-20T10:40:00Z");
const NOW_MS = NOW.getTime();
const TTL_MS = LADDER_CHECKIN_TOKEN_TTL_SECONDS * 1000;
const LADDER = "L1";
const MATCH = "m1";
const matchPath = `ladders/${LADDER}/ladderMatches/${MATCH}`;

const clearEmulator = async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" },
  );
};

const player = (userId: string) => ({ userId, username: userId, firstName: userId, lastName: "" });

const profileDetail = (XP = 500) => ({
  XP,
  prevGameXP: 0,
  numberOfGamesPlayed: 0,
  numberOfWins: 0,
  numberOfLosses: 0,
  winPercentage: 0,
  highestWinStreak: 0,
  highestLossStreak: 0,
  winStreak3: 0,
  winStreak5: 0,
  winStreak7: 0,
  totalPoints: 0,
  demonWin: 0,
  totalPointDifference: 0,
  lastActive: null,
});

const participant = (userId: string) => ({
  userId,
  username: userId,
  competitionXP: 100,
  prevGameXP: 0,
  numberOfGamesPlayed: 0,
  numberOfWins: 0,
  numberOfLosses: 0,
  winPercentage: 0,
  resultLog: [],
  matchResultLog: [],
  pointDifferenceLog: [],
  totalPointDifference: 0,
  averagePointDifference: 0,
  currentStreak: { type: null, count: 0 },
  highestWinStreak: 0,
  highestLossStreak: 0,
  winStreak3: 0,
  winStreak5: 0,
  winStreak7: 0,
  demonWin: 0,
  totalPoints: 0,
});

const shell = (gameId: string, gameNumber: number) => ({
  gameId,
  gameNumber,
  gamescore: "",
  result: null,
  approvalStatus: "",
  numberOfApprovals: 0,
  numberOfDeclines: 0,
  approvers: [],
  reporter: "",
  team1: { player1: player("a"), player2: null, score: null },
  team2: { player1: player("b"), player2: null, score: null },
});

const arrival = { verifiedAt: new Date("2026-12-20T09:55:00Z"), distanceMeters: 10, accuracyMeters: 10 };

const seed = async ({
  match = {},
  ladder = {},
}: { match?: Record<string, unknown>; ladder?: Record<string, unknown> } = {}) => {
  await db.doc(`ladders/${LADDER}`).set({ ladderId: LADDER, name: "Winter Ladder", status: "active", entryFee: 0, ...ladder });
  for (const id of ["a", "b"]) {
    await db.doc(`users/${id}`).set({ userId: id, username: id, profileDetail: profileDetail() });
    await db.doc(`ladders/${LADDER}/ladderParticipants/${id}`).set(participant(id));
  }
  await db.doc(matchPath).set({
    ladderMatchId: MATCH,
    participants: ["a", "b"],
    createdBy: "a",
    acceptedBy: "b",
    matchStatus: "accepted",
    bestOf: 3,
    matchDate: "20-12-2026",
    matchTime: { start: "10:00", end: "11:00" },
    court: { courtId: "c1", courtName: "Park Courts", location: { latitude: 51.5, longitude: -0.1 } },
    checkIn: { checkedInBy: ["a", "b"], checkedInAt: {}, completed: true },
    arrivals: { a: arrival, b: arrival },
    games: [shell("g1", 1), shell("g2", 2), shell("g3", 3)],
    ...match,
  });
};

const readMatch = async () => (await db.doc(matchPath).get()).data() as admin.firestore.DocumentData;

const report = (userId = "a", over: Record<string, unknown> = {}) =>
  runReportLadderGame({
    db,
    userId,
    ladderId: LADDER,
    matchId: MATCH,
    gameId: "g1",
    score1: 21,
    score2: 15,
    now: NOW,
    ...over,
  });

const approve = (userId = "b", gameId = "g1") =>
  runApproveLadderGame({ db, userId, ladderId: LADDER, matchId: MATCH, gameId, now: NOW });

beforeEach(async () => {
  await clearEmulator();
});

describe("reportLadderGame", () => {
  it("saves the game the server built, with the server's report time", async () => {
    await seed();
    expect(await report()).toEqual({ success: true, opponentUserIds: ["b"] });
    const match = await readMatch();
    expect(match.games[0]).toMatchObject({
      gamescore: "21-15",
      approvalStatus: "Pending",
      reporter: "a",
      reportedTime: "10:40",
      date: "20-12-2026",
    });
    expect(match.gameReportedAt.g1).toBeInstanceOf(admin.firestore.Timestamp);
  });

  it("treats the same report sent twice as done", async () => {
    await seed();
    await report();
    expect(await report()).toEqual({ success: true, opponentUserIds: [] });
  });

  it("refuses before everyone has checked in, out of order, or from outside the match", async () => {
    await seed({ match: { checkIn: { checkedInBy: ["a"], checkedInAt: {}, completed: false } } });
    expect(await report()).toMatchObject({ success: false, reason: "not_checked_in" });
    await seed();
    expect(await report("a", { gameId: "g2" })).toMatchObject({ success: false, reason: "match_decided" });
    expect(await report("x")).toMatchObject({ success: false, reason: "not_a_participant" });
    expect((await readMatch()).games[0].approvalStatus).toBe("");
  });
});

describe("approveLadderGame", () => {
  it("scores the game once the opponent approves", async () => {
    await seed();
    await report();
    expect(await approve()).toEqual({ success: true, fullyApproved: true, matchCompleted: false });
    const match = await readMatch();
    expect(match.games[0].approvalStatus).toBe("approved");
    expect(match.games[0].approvers).toEqual([{ userId: "b", username: "b" }]);
    const winner = (await db.doc(`ladders/${LADDER}/ladderParticipants/a`).get()).data();
    const loser = (await db.doc(`ladders/${LADDER}/ladderParticipants/b`).get()).data();
    expect(winner?.numberOfWins).toBe(1);
    expect(loser?.numberOfLosses).toBe(1);
    expect(winner?.competitionXP).toBeGreaterThan(100);
    const user = (await db.doc("users/a").get()).data();
    expect(user?.profileDetail.numberOfWins).toBe(1);
  });

  it("refuses the reporter", async () => {
    await seed();
    await report();
    expect(await approve("a")).toEqual({ success: false, reason: "not_opponent" });
  });

  it("scores once when the approval is sent twice at the same time", async () => {
    await seed();
    await report();
    const results = await Promise.all([approve(), approve()]);
    expect(results.every((r) => r.success)).toBe(true);
    const winner = (await db.doc(`ladders/${LADDER}/ladderParticipants/a`).get()).data();
    expect(winner?.numberOfWins).toBe(1);
  });
});

describe("disputes", () => {
  const open = (userId = "b") =>
    runOpenLadderDispute({
      db,
      userId,
      ladderId: LADDER,
      matchId: MATCH,
      gameId: "g1",
      score1: 15,
      score2: 21,
      evidence: { note: "It was the other way round" },
      now: NOW,
    });

  it("opens with the original game taken from the match", async () => {
    await seed();
    await report();
    const outcome = await open();
    expect(outcome.success).toBe(true);
    const disputeId = (outcome as { disputeId: string }).disputeId;
    const dispute = (await db.doc(`disputes/${disputeId}`).get()).data();
    expect(dispute?.originalGame.gamescore).toBe("21-15");
    expect(dispute?.disputedGame.gamescore).toBe("15-21");
    expect(dispute?.participantIds).toEqual(["a", "b"]);
    expect((await readMatch()).games[0].approvalStatus).toBe("disputed");
    expect(await open()).toMatchObject({ success: false, reason: "exists" });
  });

  it("refuses the reporter opening one", async () => {
    await seed();
    await report();
    expect(await open("a")).toMatchObject({ success: false, reason: "not_opponent" });
  });

  it("adds evidence, then the reporter accepts the corrected score and it is scored", async () => {
    await seed();
    await report();
    const { disputeId } = (await open()) as { disputeId: string };
    expect(
      await runAddLadderDisputeEvidence({ db, userId: "a", disputeId, evidence: { note: "Fair enough" }, now: NOW }),
    ).toEqual({ success: true });
    expect(
      await runResolveLadderDispute({ db, userId: "b", disputeId, action: "accept", now: NOW }),
    ).toEqual({ success: false, reason: "not_reporter_side" });
    expect(
      await runResolveLadderDispute({ db, userId: "a", disputeId, action: "accept", now: NOW }),
    ).toEqual({ success: true });
    const dispute = (await db.doc(`disputes/${disputeId}`).get()).data();
    expect(dispute).toMatchObject({ stage: "resolved", resolution: "upheld", resolvedBy: "a" });
    const match = await readMatch();
    expect(match.games[0]).toMatchObject({ gamescore: "15-21", approvalStatus: "approved" });
    const b = (await db.doc(`ladders/${LADDER}/ladderParticipants/b`).get()).data();
    expect(b?.numberOfWins).toBe(1);
    expect(
      await runResolveLadderDispute({ db, userId: "a", disputeId, action: "accept", now: NOW }),
    ).toEqual({ success: true });
  });

  it("lets only the opener cancel", async () => {
    await seed();
    await report();
    const { disputeId } = (await open()) as { disputeId: string };
    expect(
      await runResolveLadderDispute({ db, userId: "a", disputeId, action: "cancel", now: NOW }),
    ).toEqual({ success: false, reason: "not_opener" });
    expect(
      await runResolveLadderDispute({ db, userId: "b", disputeId, action: "cancel", now: NOW }),
    ).toEqual({ success: true });
    expect((await readMatch()).games[0]).toMatchObject({ gamescore: "21-15", approvalStatus: "approved" });
  });
});

describe("check-in", () => {
  const notCheckedIn = { checkIn: null };
  const issue = (userId: string, deviceId: string) =>
    runIssueLadderCheckInToken({ db, secret: SECRET, userId, ladderId: LADDER, matchId: MATCH, deviceId, nowMs: NOW_MS });
  const scan = (
    userId: string,
    deviceId: string,
    token: { window: number; signature: string },
    displayerId: string,
    nowMs = NOW_MS,
  ) =>
    runCheckInLadderMatch({
      db,
      secret: SECRET,
      userId,
      ladderId: LADDER,
      matchId: MATCH,
      deviceId,
      proof: { method: "qr", displayerId, ...token },
      nowMs,
    });

  it("checks in both players from a fresh QR on another phone", async () => {
    await seed({ match: notCheckedIn });
    const token = (await issue("a", "phone-a")) as { window: number; signature: string; code: string; expiresAtMs: number };
    expect(token.code).toHaveLength(6);
    expect(token.expiresAtMs).toBe((getLadderCheckInWindow(NOW_MS) + 1) * TTL_MS);
    expect(await scan("b", "phone-b", token, "a")).toEqual({ success: true });
    expect((await readMatch()).checkIn).toMatchObject({ checkedInBy: ["b", "a"], completed: true });
    const devices = (await db.doc(`ladderMatchCheckIns/${LADDER}_${MATCH}`).get()).data()?.devices;
    expect(Object.keys(devices).sort()).toEqual(["a", "b"]);
    expect(devices.a).not.toBe("phone-a");
  });

  it("refuses one phone checking in both sides", async () => {
    await seed({ match: notCheckedIn });
    const token = (await issue("a", "phone-1")) as { window: number; signature: string };
    expect(await scan("b", "phone-1", token, "a")).toEqual({ success: false, reason: "same_device" });
  });

  it("refuses a forged or old token", async () => {
    await seed({ match: notCheckedIn });
    const token = (await issue("a", "phone-a")) as { window: number; signature: string };
    expect(await scan("b", "phone-b", { ...token, signature: "forged" }, "a")).toEqual({
      success: false,
      reason: "invalid_code",
    });
    expect(await scan("b", "phone-b", token, "a", NOW_MS + 3 * TTL_MS)).toEqual({
      success: false,
      reason: "code_expired",
    });
  });

  it("checks in with the typed code, and says when it has expired", async () => {
    await seed({ match: notCheckedIn });
    const { code } = (await issue("a", "phone-a")) as { code: string };
    const typed = (value: string, nowMs = NOW_MS) =>
      runCheckInLadderMatch({
        db,
        secret: SECRET,
        userId: "b",
        ladderId: LADDER,
        matchId: MATCH,
        deviceId: "phone-b",
        proof: { method: "code", code: value },
        nowMs,
      });
    expect(await typed(code, NOW_MS + 3 * TTL_MS)).toEqual({ success: false, reason: "code_expired" });
    expect(await typed("ZZZZZZ")).toEqual({ success: false, reason: "invalid_code" });
    expect(await typed(code.toLowerCase())).toEqual({ success: true });
    expect((await readMatch()).checkIn.completed).toBe(true);
  });

  it("refuses when either player's arrival isn't on record", async () => {
    await seed({ match: { ...notCheckedIn, arrivals: { b: arrival } } });
    const token = (await issue("a", "phone-a")) as { window: number; signature: string };
    expect(await scan("b", "phone-b", token, "a")).toEqual({ success: false, reason: "not_arrived" });
  });

  it("refuses a court with no location", async () => {
    await seed({ match: { ...notCheckedIn, court: { courtId: "c1", courtName: "Park Courts" } } });
    const token = (await issue("a", "phone-a")) as { window: number; signature: string };
    expect(await scan("b", "phone-b", token, "a")).toEqual({ success: false, reason: "court_location_missing" });
  });

  describe("doubles partners on one phone", () => {
    const doubles = {
      ...notCheckedIn,
      participants: ["a", "c", "b", "d"],
      teams: [
        { teamId: "t1", teamKey: "k1", playerIds: ["a", "c"] },
        { teamId: "t2", teamKey: "k2", playerIds: ["b", "d"] },
      ],
      arrivals: { a: arrival, b: arrival, c: arrival, d: arrival },
    };
    const signed = (userId: string) => ({
      window: getLadderCheckInWindow(NOW_MS),
      signature: signLadderCheckInToken(SECRET, {
        ladderId: LADDER,
        ladderMatchId: MATCH,
        userId,
        window: getLadderCheckInWindow(NOW_MS),
      }),
    });
    const run = async (entryFee: number) => {
      await seed({ match: doubles, ladder: { entryFee } });
      await issue("a", "phone-a");
      await issue("c", "phone-c");
      expect(await scan("b", "phone-shared", signed("a"), "a")).toEqual({ success: true });
      return scan("d", "phone-shared", signed("c"), "c");
    };

    it("allows it on a free ladder", async () => {
      expect(await run(0)).toEqual({ success: true });
    });

    it("refuses it on a paid ladder", async () => {
      expect(await run(10)).toEqual({ success: false, reason: "same_device" });
    });
  });

  it("gives an issued code only to a player in an accepted match", async () => {
    await seed({ match: notCheckedIn });
    expect(await issue("x", "phone-x")).toEqual({ success: false, reason: "unavailable" });
    expect(getLadderCheckInCode("abc")).toHaveLength(3);
  });
});

describe("reportLadderNoShow", () => {
  const AFTER_GRACE = new Date("2026-12-20T10:31:00Z");
  const noShow = () =>
    runReportLadderNoShow({ db, userId: "a", ladderId: LADDER, matchId: MATCH, now: AFTER_GRACE });

  it("files the report with the reporter as the walkover winner, once", async () => {
    await seed({ match: { checkIn: null, arrivals: { a: arrival } } });
    expect(await noShow()).toEqual({ success: true });
    const reports = await db.collection("reports").get();
    expect(reports.docs).toHaveLength(1);
    expect(reports.docs[0].data()).toMatchObject({
      reason: "no_show",
      reportedBy: "a",
      status: "pending",
      target: { type: "player", userIds: ["b"] },
      walkover: { winnerType: "player", winnerUserIds: ["a"] },
    });
    expect((await readMatch()).noShowReported).toBe(true);
    expect(await noShow()).toEqual({ success: false, reason: "exists" });
  });

  it("refuses when the opponent has arrived", async () => {
    await seed({ match: { checkIn: null } });
    expect(await noShow()).toEqual({ success: false, reason: "opponent_arrived" });
  });
});
