import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_ENTRY_CARDS_COLLECTION,
  LADDER_ENTRY_FAILURE_REASON,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUT_STATUS,
  LADDER_STATUS,
  LADDER_TEAM_ENTRY_STATUS,
  LADDER_TYPE,
  REPORT_REASONS,
  REPORT_STATUS,
} from "courtchamps-shared/types";
import {
  createRootTeam,
  getLadderEntryPrice,
  getLadderEntryShare,
  getLadderTeamEntryStatus,
  toMinorUnits,
  getLadderPrizeClaimDeadline,
  NOTIFICATION_CATALOGUE,
} from "courtchamps-shared/helpers";
import { TERMS_EFFECTIVE_DATE } from "courtchamps-shared";

const PROJECT_ID = "demo-courtchamps";

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Run these tests with `npm run test:emulator` so the Firestore emulator is running.");
}

if (admin.apps.length === 0) admin.initializeApp({ projectId: PROJECT_ID });

import {
  ladderEntryFailureReason,
  openLadderEntryPayment,
  PARTNER_REMINDER_MINUTES,
  recordLadderEntryPaymentIntent,
  readLadderTeamEntry,
  readLadderPaymentHistory,
  readPendingLadderTeamShares,
  refundLadderEntryWithoutPlace,
  refundLeftLadderEntry,
  remindLadderTeamPartner,
  withdrawLadderTeamEntry,
} from "./ladderEntryPayments";
import {
  readLadderPrizeCashWaiting,
  settleLadderPrizeClaims,
  sendAwaitingLadderPrizeCash,
  sendLadderPrizeCash,
  ladderPrizePayoutRef,
} from "./ladderPrizeCash";
import { refundCancelledLadderEntries, refundUnjoinedLadderEntries } from "./settleLadderPayments";

const db = admin.firestore();
const now = new Date("2026-12-01T12:00:00Z");
const ENTRY_FEE = 20;
const { total: TOTAL } = getLadderEntryPrice(ENTRY_FEE);

const clearEmulator = async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" },
  );
};

interface FakeStripe {
  stripe: Stripe;
  intents: Map<string, Stripe.PaymentIntent>;
  refunds: Array<{ payment_intent: string; amount: number; key?: string }>;
  transfers: Stripe.Transfer[];
  failTransfers: boolean;
  captured: string[];
  released: string[];
  cardOf: Map<string, string>;
}

const fakeStripe = (): FakeStripe => {
  const fake: FakeStripe = {
    stripe: null as unknown as Stripe,
    intents: new Map(),
    refunds: [],
    transfers: [],
    failTransfers: false,
    captured: [],
    released: [],
    cardOf: new Map(),
  };
  const settle = (id: string, change: Partial<Stripe.PaymentIntent>) => {
    const intent = { ...fake.intents.get(id)!, ...change } as Stripe.PaymentIntent;
    fake.intents.set(id, intent);
    return intent;
  };
  let seq = 0;
  fake.stripe = {
    getApiField: () => "2026-11-18.endive",
    customers: { create: async () => ({ id: `cus_${++seq}` }) },
    ephemeralKeys: { create: async () => ({ secret: `ek_${++seq}` }) },
    paymentIntents: {
      create: async (params: Stripe.PaymentIntentCreateParams) => {
        const intent = {
          id: `pi_${++seq}`,
          client_secret: `pi_secret_${seq}`,
          status: "requires_payment_method",
          amount: params.amount,
          capture_method: params.capture_method,
          metadata: params.metadata,
        } as unknown as Stripe.PaymentIntent;
        fake.intents.set(intent.id, intent);
        return intent;
      },
      retrieve: async (id: string) => fake.intents.get(id),
      capture: async (id: string) => {
        if (fake.intents.get(id)?.status !== "requires_capture") return fake.intents.get(id);
        fake.captured.push(id);
        return settle(id, { status: "succeeded" });
      },
      cancel: async (id: string, params: Stripe.PaymentIntentCancelParams) => {
        if (fake.intents.get(id)?.status !== "requires_capture") return fake.intents.get(id);
        fake.released.push(id);
        return settle(id, { status: "canceled", cancellation_reason: params.cancellation_reason ?? null });
      },
    },
    paymentMethods: {
      retrieve: async (id: string) => ({ id, card: { fingerprint: fake.cardOf.get(id) } }),
    },
    refunds: {
      create: async (params: { payment_intent: string; amount: number }, options?: { idempotencyKey?: string }) => {
        if (fake.refunds.some((refund) => refund.key && refund.key === options?.idempotencyKey)) return {};
        fake.refunds.push({ ...params, key: options?.idempotencyKey });
        return { id: `re_${++seq}` };
      },
    },
    transfers: {
      list: async ({ destination }: { destination: string }) => ({
        data: fake.transfers.filter((transfer) => transfer.destination === destination),
      }),
      create: async (params: Stripe.TransferCreateParams) => {
        if (fake.failTransfers) throw new Error("insufficient funds");
        const transfer = { id: `tr_${++seq}`, ...params } as unknown as Stripe.Transfer;
        fake.transfers.push(transfer);
        return transfer;
      },
    },
  } as unknown as Stripe;
  return fake;
};

/** The payment sheet succeeded with this card: Stripe holds the money until it is captured. */
const hold = (fake: FakeStripe, id: string, fingerprint: string) => {
  fake.cardOf.set(`pm_${id}`, fingerprint);
  const intent = { ...fake.intents.get(id)!, status: "requires_capture", payment_method: `pm_${id}` } as Stripe.PaymentIntent;
  fake.intents.set(id, intent);
  return intent;
};

const succeed = (fake: FakeStripe, id: string) => {
  const intent = { ...fake.intents.get(id)!, status: "succeeded" } as Stripe.PaymentIntent;
  fake.intents.set(id, intent);
  return intent;
};

const seedLadder = (over: Record<string, unknown> = {}) =>
  db.doc("ladders/L1").set({
    ladderId: "L1",
    name: "North London Ladder",
    entryFee: ENTRY_FEE,
    currencyType: "GBP",
    ladderType: LADDER_TYPE.SINGLES,
    status: LADDER_STATUS.REGISTRATION_OPEN,
    participantCount: 0,
    maxPlayers: 128,
    ...over,
  });

const payment = async (key = "u1") => (await db.doc(`ladders/L1/entryPayments/${key}`).get()).data();

let fake: FakeStripe;

beforeEach(async () => {
  await clearEmulator();
  fake = fakeStripe();
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  await db.doc("users/u1").set({ profileDetail: { cashWon: 0 } });
  await db.doc("users/u2").set({ profileDetail: {} });
});

const open = (over: Partial<Parameters<typeof openLadderEntryPayment>[0]> = {}) =>
  openLadderEntryPayment({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now, ...over });

describe("entry payments", () => {
  it("opens one payment for the entry fee plus the platform fee", async () => {
    await seedLadder();
    const sheet = await open();
    expect(sheet).toMatchObject({ alreadyPaid: false, entrantKey: "u1", total: TOTAL, currencyType: "GBP" });
    expect(sheet.paymentIntentClientSecret).toBeTruthy();
    const [intent] = [...fake.intents.values()];
    expect(intent.amount).toBe(toMinorUnits(TOTAL));
    expect(await payment()).toMatchObject({
      status: LADDER_ENTRY_PAYMENT_STATUS.PENDING,
      payerId: "u1",
      playerIds: ["u1"],
      entryFee: ENTRY_FEE,
      total: TOTAL,
      joinedAt: null,
    });
    expect((await db.doc("paymentAccounts/u1").get()).data()?.stripeCustomerId).toBeTruthy();
  });

  it("reuses an unpaid payment instead of opening another", async () => {
    await seedLadder();
    await open();
    await open();
    expect(fake.intents.size).toBe(1);
  });

  it("refuses free, closed and full ladders, and players already on it", async () => {
    await seedLadder({ entryFee: 0 });
    await expect(open()).rejects.toThrow("free");
    await seedLadder({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    await expect(open()).rejects.toThrow("closed");
    await seedLadder({ participantCount: 128 });
    await expect(open()).rejects.toThrow("full");
    await seedLadder();
    await db.doc("ladders/L1/ladderParticipants/u1").set({ userId: "u1" });
    await expect(open()).rejects.toThrow("already_joined");
    expect(fake.intents.size).toBe(0);
  });

  it("refuses a player blocked by account strikes", async () => {
    await seedLadder();
    const strike = (index: number) => ({
      target: { userIds: ["u1"] },
      status: REPORT_STATUS.APPROVED,
      reason: REPORT_REASONS.NO_SHOW,
      ladderId: `L${index}`,
      resolvedAt: new Date(now.getTime() - index * 24 * 3600 * 1000),
    });
    await Promise.all([1, 2, 3, 4, 5].map((index) => db.collection("reports").add(strike(index))));
    await expect(open()).rejects.toThrow("account_blocked");
    expect(fake.intents.size).toBe(0);
  });

  it("marks the payment paid only when Stripe says it succeeded, once", async () => {
    await seedLadder();
    await open();
    const [id] = [...fake.intents.keys()];
    await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: fake.intents.get(id)!, now });
    expect((await payment())?.status).toBe(LADDER_ENTRY_PAYMENT_STATUS.PENDING);
    await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: succeed(fake, id), now });
    expect(await payment()).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
    expect(await open()).toMatchObject({ alreadyPaid: true });
  });
});

const intentOf = async (userId: string) => (await payment(userId))?.paymentIntentId as string;

/** The player pays through the sheet with this card, and the app confirms. */
const payWithCard = async (userId: string, fingerprint: string, over: Partial<Parameters<typeof open>[0]> = {}) => {
  await open({ userId, ...over });
  const id = await intentOf(userId);
  await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: hold(fake, id, fingerprint), now });
  return id;
};

describe("one card per entry", () => {
  it("holds the entry fee and charges it once the card is checked", async () => {
    await seedLadder();
    const id = await payWithCard("u1", "card_A");
    expect(fake.intents.get(id)?.capture_method).toBe("manual");
    expect(fake.captured).toEqual([id]);
    expect(await payment("u1")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
    expect((await db.doc(`ladders/L1/${LADDER_ENTRY_CARDS_COLLECTION}/card_A`).get()).data()).toMatchObject({ payerId: "u1", entrantKey: "u1" });
  });

  it("releases the hold without charging when the card already paid for another player's entry", async () => {
    await seedLadder();
    await payWithCard("u1", "card_A");
    const second = await payWithCard("u2", "card_A");
    expect(fake.captured).not.toContain(second);
    expect(fake.released).toEqual([second]);
    expect(await payment("u2")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.FAILED });
    expect(ladderEntryFailureReason(fake.intents.get(second)!)).toBe(LADDER_ENTRY_FAILURE_REASON.CARD_ALREADY_USED);
    expect((await db.doc(`ladders/L1/${LADDER_ENTRY_CARDS_COLLECTION}/card_A`).get()).data()).toMatchObject({ payerId: "u1" });

    const other = await payWithCard("u2", "card_B");
    expect(fake.captured).toContain(other);
    expect(await payment("u2")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
  });

  it("decides once, however many times Stripe and the app report the same hold", async () => {
    await seedLadder();
    const id = await payWithCard("u1", "card_A");
    await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: hold(fake, id, "card_A"), now });
    expect(fake.captured).toEqual([id]);
    expect(fake.released).toEqual([]);
    expect(await payment("u1")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
  });

  it("lets the card pay again once the entry it paid for was refunded or never charged", async () => {
    await seedLadder();
    await payWithCard("u1", "card_A");
    await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now });
    const second = await payWithCard("u2", "card_A");
    expect(fake.captured).toContain(second);
    expect(await payment("u2")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
  });

  it("lets the same player pay with their card again after leaving", async () => {
    await seedLadder();
    await payWithCard("u1", "card_A");
    await db.doc("ladders/L1/entryPayments/u1").update({ status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED });
    const again = await payWithCard("u1", "card_A");
    expect(fake.captured).toContain(again);
  });

  it("settles a held payment when the player reopens the sheet, instead of opening another", async () => {
    await seedLadder();
    await open();
    hold(fake, await intentOf("u1"), "card_A");
    expect(await open()).toMatchObject({ alreadyPaid: true });
    expect(fake.intents.size).toBe(1);
    expect(await payment("u1")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
  });

  it("charges a payment with no card to check, such as a bank payment", async () => {
    await seedLadder();
    await open();
    const id = await intentOf("u1");
    fake.intents.set(id, { ...fake.intents.get(id)!, status: "requires_capture", payment_method: null } as Stripe.PaymentIntent);
    await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: fake.intents.get(id)!, now });
    expect(fake.captured).toEqual([id]);
  });
});

const paidEntry = async (over: Record<string, unknown> = {}) => {
  await open();
  const [id] = [...fake.intents.keys()];
  await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: succeed(fake, id), now });
  if (Object.keys(over).length) await db.doc("ladders/L1/entryPayments/u1").update(over);
  return id;
};

describe("refunds", () => {
  it("refunds everything when a paid entry never got its place", async () => {
    await seedLadder();
    const id = await paidEntry();
    expect(await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now })).toEqual({ refunded: TOTAL });
    expect(fake.refunds).toEqual([expect.objectContaining({ payment_intent: id, amount: toMinorUnits(TOTAL) })]);
    expect(await payment()).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED, refundReason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED });
  });

  it("keeps the platform fee when a player leaves before their first match", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    const result = await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now });
    expect(result).toEqual({ refunded: ENTRY_FEE });
    expect(fake.refunds[0].amount).toBe(toMinorUnits(ENTRY_FEE));
  });

  it("refuses while the player still holds the place, or after registration closed", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    await db.doc("ladders/L1/ladderParticipants/u1").set({ userId: "u1" });
    await expect(
      refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now }),
    ).rejects.toThrow("still_joined");
    await db.doc("ladders/L1/ladderParticipants/u1").delete();
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    await expect(
      refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now }),
    ).rejects.toThrow("registration_closed");
    expect(fake.refunds).toHaveLength(0);
  });

  it("refunds a cancelled ladder's entries in full, once", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.CANCELLED, entryRefundsDue: true });
    expect(await refundCancelledLadderEntries({ db, stripe: fake.stripe, now })).toBe(1);
    expect(await refundCancelledLadderEntries({ db, stripe: fake.stripe, now })).toBe(0);
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(TOTAL) })]);
    expect((await db.doc("ladders/L1").get()).data()?.entryRefundsDue).toBe(false);
  });

  it("sweeps unjoined entries after the grace period but not players who joined", async () => {
    await seedLadder();
    const earlier = new Date(now.getTime() - 31 * 60 * 1000);
    await paidEntry({ paidAt: earlier });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now: new Date(now.getTime() - 10 * 60 * 1000) })).toBe(0);
    await db.doc("ladders/L1/ladderParticipants/u1").set({ userId: "u1" });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(0);
    expect((await payment())?.joinedAt).toBeTruthy();
    expect(fake.refunds).toHaveLength(0);
  });
});

describe("refund on leaving, without the app asking", () => {
  const left = (entrantKey = "u1") => refundLeftLadderEntry({ db, stripe: fake.stripe, ladderId: "L1", entrantKey, now });

  it("refunds the entry fee when a paid player left during registration, once", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    expect(await left()).toBe(1);
    expect(await payment()).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.LEFT_BEFORE_FIRST_MATCH });
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(ENTRY_FEE) })]);
    expect(await left()).toBe(0);
    expect(fake.refunds).toHaveLength(1);
  });

  it("does nothing when the app already refunded the leave", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", now });
    expect(await left()).toBe(0);
    expect(fake.refunds).toHaveLength(1);
  });

  it("refunds nothing once registration has closed, for a player who rejoined, or on a free ladder", async () => {
    await seedLadder({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    await db.doc("ladders/L1/entryPayments/u1").set({
      entrantKey: "u1",
      ladderId: "L1",
      payerId: "u1",
      playerIds: ["u1"],
      status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
      joinedAt: now,
    });
    expect(await left()).toBe(0);
    await seedLadder();
    await db.doc("ladders/L1/ladderParticipants/u1").set({ userId: "u1" });
    expect(await left()).toBe(0);
    await db.doc("ladders/L1/ladderParticipants/u1").delete();
    await seedLadder({ entryFee: 0 });
    expect(await left()).toBe(0);
    expect(fake.refunds).toHaveLength(0);
  });
});

describe("unjoined sweep", () => {
  it("refunds in full an entry paid over the grace period ago that never took its place", async () => {
    await seedLadder();
    await paidEntry({ paidAt: new Date(now.getTime() - 31 * 60 * 1000) });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(1);
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(TOTAL) })]);
    expect(await payment()).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED });
  });
});

const players = [
  { userId: "u1", username: "one" },
  { userId: "u2", username: "two" },
];
const { teamKey: TEAM_KEY } = createRootTeam({ players: players as never, createdBy: "u1", teamId: "T1" });
const SHARE = getLadderEntryShare({ entryFee: ENTRY_FEE, playerIds: ["u1", "u2"], userId: "u1" });

const seedDoubles = async (over: Record<string, unknown> = {}) => {
  await seedLadder({ ladderType: LADDER_TYPE.DOUBLES, ...over });
  await db.doc("teams/T1").set({ players, playerIds: ["u1", "u2"], createdBy: "u1", status: "active" });
  await db.doc("users/u1").set({ firstName: "Sam" }, { merge: true });
};

const payShare = async (userId: string, paidAt = now) => {
  await open({ userId, teamId: "T1" });
  const { paymentIntentId } = (await payment(userId)) as { paymentIntentId: string };
  await recordLadderEntryPaymentIntent({ db, stripe: fake.stripe, paymentIntent: succeed(fake, paymentIntentId), now });
  await db.doc(`ladders/L1/entryPayments/${userId}`).update({ paidAt });
  return paymentIntentId;
};

const titleOf = (key: keyof typeof NOTIFICATION_CATALOGUE) => NOTIFICATION_CATALOGUE[key].title;

const notificationsOf = async (userId: string) =>
  (await db.collection(`users/${userId}/notifications`).get()).docs.map((doc) => doc.data());

const teamStatus = async () =>
  getLadderTeamEntryStatus({
    teamKey: TEAM_KEY,
    playerIds: ["u1", "u2"],
    payments: (await db.collection("ladders/L1/entryPayments").get()).docs.map((doc) => doc.data()) as never,
  }).status;

describe("doubles split entry", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("has each partner pay their own half of the team's entry, keyed by player", async () => {
    await seedDoubles();
    const sheet = await open({ userId: "u2", teamId: "T1" });
    expect(sheet).toMatchObject({ entrantKey: TEAM_KEY, total: SHARE.total });
    expect(SHARE).toEqual({ entryFee: ENTRY_FEE / 2, platformFee: 1, total: 11 });
    expect(await payment("u2")).toMatchObject({
      payerId: "u2",
      entrantKey: TEAM_KEY,
      teamKey: TEAM_KEY,
      teamId: "T1",
      playerIds: ["u1", "u2"],
      entryFee: SHARE.entryFee,
      total: SHARE.total,
    });
    const [intent] = [...fake.intents.values()];
    expect(intent.amount).toBe(toMinorUnits(SHARE.total));
    expect(intent.metadata).toMatchObject({ payerId: "u2", entrantKey: TEAM_KEY });
    await expect(open({ userId: "u3", teamId: "T1" })).rejects.toThrow("not on this team");
  });

  it("asks the partner to pay once the first share is paid, and is paid when both are", async () => {
    await seedDoubles();
    await payShare("u1");
    expect(await teamStatus()).toBe(LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER);
    const [prompt] = await notificationsOf("u2");
    expect(prompt).toMatchObject({
      title: titleOf("ladderEntry.partnerPaid"),
      data: expect.objectContaining({ action: "teamEntryPayment", teamKey: TEAM_KEY, teamId: "T1" }),
    });
    expect(prompt.message).toContain("Sam paid their share");
    await payShare("u2");
    expect(await teamStatus()).toBe(LADDER_TEAM_ENTRY_STATUS.PAID);
    expect(await notificationsOf("u1")).toHaveLength(0);
  });

  it("lets partners pay both shares of their team with one card, but not another team's", async () => {
    await seedDoubles();
    await payWithCard("u1", "card_A", { teamId: "T1" });
    await payWithCard("u2", "card_A", { teamId: "T1" });
    expect(await teamStatus()).toBe(LADDER_TEAM_ENTRY_STATUS.PAID);

    const others = [
      { userId: "u3", username: "three" },
      { userId: "u4", username: "four" },
    ];
    await db.doc("teams/T2").set({ players: others, playerIds: ["u3", "u4"], createdBy: "u3", status: "active" });
    await db.doc("users/u3").set({ profileDetail: {} });
    const blocked = await payWithCard("u3", "card_A", { teamId: "T2" });
    expect(fake.released).toEqual([blocked]);
    expect(await payment("u3")).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.FAILED });
  });

  it("refuses a player who already paid for another team on the ladder", async () => {
    await seedDoubles();
    await payShare("u1");
    await db.doc("users/u3").set({});
    await db.doc("teams/T2").set({
      players: [{ userId: "u1" }, { userId: "u3" }],
      playerIds: ["u1", "u3"],
      createdBy: "u1",
      status: "active",
    });
    await expect(open({ userId: "u1", teamId: "T2" })).rejects.toThrow("paid_for_another_team");
  });

  it("refunds in full when the player who paid cancels, and tells the partner", async () => {
    await seedDoubles();
    const intent = await payShare("u1");
    const withdraw = () => withdrawLadderTeamEntry({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", teamKey: TEAM_KEY, now });
    expect(await withdraw()).toEqual({ refunded: SHARE.total });
    expect(fake.refunds).toEqual([expect.objectContaining({ payment_intent: intent, amount: toMinorUnits(SHARE.total) })]);
    expect(await payment("u1")).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.ENTRY_CANCELLED });
    expect((await notificationsOf("u2")).map((notification) => notification.title)).toContain(titleOf("ladderEntry.cancelled"));
    await expect(withdraw()).rejects.toThrow("team_unpaid");
  });

  it("refunds the player who paid in full when the partner declines", async () => {
    await seedDoubles();
    await payShare("u1");
    expect(
      await withdrawLadderTeamEntry({ db, stripe: fake.stripe, userId: "u2", ladderId: "L1", teamKey: TEAM_KEY, now }),
    ).toEqual({ refunded: 0 });
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(SHARE.total) })]);
    expect(await payment("u1")).toMatchObject({
      status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED,
      refundReason: LADDER_ENTRY_REFUND_REASON.PARTNER_DID_NOT_PAY,
    });
    expect((await notificationsOf("u1")).map((notification) => notification.title)).toContain(titleOf("ladderEntry.partnerDeclined"));
  });

  it("can't be withdrawn once both have paid", async () => {
    await seedDoubles();
    await payShare("u1");
    await payShare("u2");
    await expect(
      withdrawLadderTeamEntry({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", teamKey: TEAM_KEY, now }),
    ).rejects.toThrow("team_paid");
    expect(fake.refunds).toHaveLength(0);
  });

  it("reminds the partner at most once an hour", async () => {
    await seedDoubles();
    await payShare("u1");
    const remind = (at: Date) => remindLadderTeamPartner({ db, userId: "u1", ladderId: "L1", teamKey: TEAM_KEY, now: at });
    const hour = PARTNER_REMINDER_MINUTES * 60 * 1000;
    expect(await remind(now)).toEqual({ reminded: true, remindAvailableAt: now.getTime() + hour });
    expect(await remind(new Date(now.getTime() + 30 * 60 * 1000))).toEqual({
      reminded: false,
      remindAvailableAt: now.getTime() + hour,
    });
    expect(await readLadderTeamEntry({ db, userId: "u1", ladderId: "L1", now })).toMatchObject({
      remindAvailableAt: now.getTime() + hour,
    });
    expect(
      await readLadderTeamEntry({ db, userId: "u1", ladderId: "L1", now: new Date(now.getTime() + hour) }),
    ).toMatchObject({ remindAvailableAt: null });
    const later = new Date(now.getTime() + 61 * 60 * 1000);
    expect(await remind(later)).toEqual({ reminded: true, remindAvailableAt: later.getTime() + hour });
    const titles = (await notificationsOf("u2")).map((notification) => notification.title);
    expect(titles.filter((title) => title === titleOf("ladderEntry.partnerReminder"))).toHaveLength(2);
    await expect(remindLadderTeamPartner({ db, userId: "u2", ladderId: "L1", teamKey: TEAM_KEY, now })).rejects.toThrow(
      "not_paid",
    );
  });

  it("lists the share the user still owes once their partner has paid, until the ladder closes", async () => {
    await seedDoubles();
    expect(await readPendingLadderTeamShares({ db, userId: "u2", now })).toEqual([]);
    await payShare("u1");
    expect(await readPendingLadderTeamShares({ db, userId: "u1", now })).toEqual([]);
    expect(await readPendingLadderTeamShares({ db, userId: "u2", now })).toEqual([
      {
        ladderId: "L1",
        ladderName: "North London Ladder",
        teamKey: TEAM_KEY,
        teamId: "T1",
        partnerId: "u1",
        partnerName: "Sam",
      },
    ]);
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    expect(await readPendingLadderTeamShares({ db, userId: "u2", now })).toEqual([]);
  });

  it("stops listing the share once the user has paid theirs", async () => {
    await seedDoubles();
    await payShare("u1");
    await payShare("u2");
    expect(await readPendingLadderTeamShares({ db, userId: "u2", now })).toEqual([]);
  });

  it("lists the user's own paid and refunded payments in their history, not their partner's or abandoned ones", async () => {
    await seedDoubles();
    await open({ userId: "u2", teamId: "T1" });
    expect(await readLadderPaymentHistory({ db, userId: "u2" })).toEqual([]);
    await payShare("u1");
    expect(await readLadderPaymentHistory({ db, userId: "u1" })).toEqual([
      expect.objectContaining({
        ladderId: "L1",
        ladderName: "North London Ladder",
        doubles: true,
        status: LADDER_ENTRY_PAYMENT_STATUS.PAID,
        total: SHARE.total,
        refundedAmount: null,
      }),
    ]);
    await withdrawLadderTeamEntry({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", teamKey: TEAM_KEY, now });
    expect(await readLadderPaymentHistory({ db, userId: "u1" })).toEqual([
      expect.objectContaining({
        status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED,
        refundedAmount: SHARE.total,
        refundReason: LADDER_ENTRY_REFUND_REASON.ENTRY_CANCELLED,
        refundedAt: now.getTime(),
      }),
    ]);
    expect(await readLadderPaymentHistory({ db, userId: "u2" })).toEqual([]);
  });

  it("keeps a half-paid share while the partner can still pay, and refunds it once registration closes", async () => {
    await seedDoubles();
    await payShare("u1", new Date(now.getTime() - 3 * 24 * 3600 * 1000));
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(0);
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(1);
    expect(await payment("u1")).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.PARTNER_DID_NOT_PAY });
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(SHARE.total) })]);
    expect((await notificationsOf("u1")).map((notification) => notification.title)).toContain(titleOf("ladderEntry.partnerDidNotPay"));
  });

  it("refunds a half-paid share once the ladder fills", async () => {
    await seedDoubles({ maxPlayers: 8 });
    await payShare("u1");
    await db.doc("ladders/L1").update({ participantCount: 8 });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(1);
  });

  it("gives a fully paid team the grace period from its last share before refunding both", async () => {
    await seedDoubles();
    await payShare("u1", new Date(now.getTime() - 3 * 24 * 3600 * 1000));
    await payShare("u2", new Date(now.getTime() - 10 * 60 * 1000));
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(0);
    const later = new Date(now.getTime() + 30 * 60 * 1000);
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now: later })).toBe(2);
    expect(fake.refunds.map((refund) => refund.amount)).toEqual([toMinorUnits(SHARE.total), toMinorUnits(SHARE.total)]);
  });

  it("stamps both shares joined when the team holds its place", async () => {
    await seedDoubles();
    await payShare("u1", new Date(now.getTime() - 60 * 60 * 1000));
    await payShare("u2", new Date(now.getTime() - 60 * 60 * 1000));
    await db.doc(`ladders/L1/ladderTeams/${TEAM_KEY}`).set({ teamKey: TEAM_KEY });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(0);
    expect((await payment("u1"))?.joinedAt).toBeTruthy();
    expect((await payment("u2"))?.joinedAt).toBeTruthy();
  });

  it("gives each partner their own entry share back, keeping the platform fee, when the team leaves", async () => {
    await seedDoubles();
    await payShare("u1");
    await payShare("u2");
    await db.doc("ladders/L1/entryPayments/u1").update({ joinedAt: now });
    await db.doc("ladders/L1/entryPayments/u2").update({ joinedAt: now });
    expect(
      await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u2", ladderId: "L1", now }),
    ).toEqual({ refunded: SHARE.entryFee });
    expect(fake.refunds.map((refund) => refund.amount)).toEqual([
      toMinorUnits(SHARE.entryFee),
      toMinorUnits(SHARE.entryFee),
    ]);
    expect(await payment("u1")).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.LEFT_BEFORE_FIRST_MATCH });
  });

  it("shows both partners where their team entry stands", async () => {
    await seedDoubles();
    expect(await readLadderTeamEntry({ db, userId: "u2", ladderId: "L1" })).toBeNull();
    await payShare("u1");
    const expected = {
      teamKey: TEAM_KEY,
      teamId: "T1",
      status: LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER,
      paidPlayerIds: ["u1"],
      shares: { u1: SHARE.total, u2: SHARE.total },
      currencyType: "GBP",
      joined: false,
      remindAvailableAt: null,
    };
    expect(await readLadderTeamEntry({ db, userId: "u2", ladderId: "L1" })).toMatchObject(expected);
    expect(await readLadderTeamEntry({ db, userId: "u1", ladderId: "L1" })).toMatchObject(expected);
    await payShare("u2");
    await db.doc(`ladders/L1/ladderTeams/${TEAM_KEY}`).set({ teamKey: TEAM_KEY });
    expect(await readLadderTeamEntry({ db, userId: "u1", ladderId: "L1" })).toMatchObject({
      status: LADDER_TEAM_ENTRY_STATUS.PAID,
      joined: true,
    });
  });

  it("refunds both partners' entry shares when the team left, without the app asking", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await seedDoubles();
    await payShare("u1");
    await payShare("u2");
    await db.doc("ladders/L1/entryPayments/u1").update({ joinedAt: now });
    await db.doc("ladders/L1/entryPayments/u2").update({ joinedAt: now });
    expect(await refundLeftLadderEntry({ db, stripe: fake.stripe, ladderId: "L1", entrantKey: TEAM_KEY, now })).toBe(2);
    expect(fake.refunds.map((refund) => refund.amount)).toEqual([
      toMinorUnits(SHARE.entryFee),
      toMinorUnits(SHARE.entryFee),
    ]);
  });

  it("refunds every share in full when the ladder is cancelled", async () => {
    await seedDoubles();
    await payShare("u1");
    await payShare("u2");
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.CANCELLED, entryRefundsDue: true });
    expect(await refundCancelledLadderEntries({ db, stripe: fake.stripe, now })).toBe(2);
    expect(fake.refunds.map((refund) => refund.amount)).toEqual([toMinorUnits(SHARE.total), toMinorUnits(SHARE.total)]);
  });
});

const seedPayout = (over: Record<string, unknown> = {}) =>
  ladderPrizePayoutRef(db, "L1", "tie1-u1").set({
    payoutId: "tie1-u1",
    ladderId: "L1",
    userId: "u1",
    currencyType: "GBP",
    status: LADDER_PRIZE_PAYOUT_STATUS.PAID,
    paid: { cash: 292, cp: 100 },
    prize: { cash: 292, cp: 100 },
    ...over,
  });

const payoutData = async () => (await ladderPrizePayoutRef(db, "L1", "tie1-u1").get()).data();
const cashWon = async () => (await db.doc("users/u1").get()).data()?.profileDetail?.cashWon;
const send = () => sendLadderPrizeCash({ db, stripe: fake.stripe, payoutRef: ladderPrizePayoutRef(db, "L1", "tie1-u1"), now });

describe("prize cash", () => {
  it("waits for bank details, tells the player, then pays once they're added", async () => {
    await seedLadder();
    await seedPayout();
    expect(await send()).toBe("awaiting_account");
    expect((await payoutData())?.cashStatus).toBe(LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT);
    const notifications = await db.collection("users/u1/notifications").get();
    expect(notifications.docs.map((doc) => doc.data().title)).toEqual([titleOf("ladderPrizes.bankDetailsNeeded")]);

    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    expect(await sendAwaitingLadderPrizeCash({ db, stripe: fake.stripe, userId: "u1", now })).toBe(1);
    expect(fake.transfers).toEqual([expect.objectContaining({ amount: 29200, currency: "gbp", destination: "acct_1" })]);
    expect(await payoutData()).toMatchObject({ cashSent: 292, cashStatus: LADDER_PRIZE_CASH_STATUS.SENT });
    expect(await cashWon()).toBe(292);
  });

  it("lists the prize cash still waiting for the player's bank, and nothing once it is sent", async () => {
    await seedLadder();
    await seedPayout();
    await send();
    const ladderName = (await db.doc("ladders/L1").get()).data()?.name;
    expect(await readLadderPrizeCashWaiting({ db, userId: "u1" })).toEqual([
      expect.objectContaining({ payoutId: "tie1-u1", ladderId: "L1", ladderName, cash: 292, currencyType: "GBP" }),
    ]);
    expect(await readLadderPrizeCashWaiting({ db, userId: "u2" })).toEqual([]);
    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    await sendAwaitingLadderPrizeCash({ db, stripe: fake.stripe, userId: "u1", now });
    expect(await readLadderPrizeCashWaiting({ db, userId: "u1" })).toEqual([]);
  });

  it("reminds a winner without bank details as the deadline nears, once each, then forfeits the prize", async () => {
    await seedLadder();
    await seedPayout();
    await send();
    const deadline = getLadderPrizeClaimDeadline((await payoutData())?.cashDueSince.toDate());
    const daysBefore = (days: number) => new Date(deadline.getTime() - days * 24 * 60 * 60 * 1000);
    const titles = async () =>
      (await db.collection("users/u1/notifications").get()).docs.map((doc) => doc.data().title).sort();

    expect(await settleLadderPrizeClaims({ db, now: daysBefore(160) })).toEqual({ reminded: 0, forfeited: 0 });
    expect(await settleLadderPrizeClaims({ db, now: daysBefore(150) })).toEqual({ reminded: 1, forfeited: 0 });
    expect(await settleLadderPrizeClaims({ db, now: daysBefore(149) })).toEqual({ reminded: 0, forfeited: 0 });
    expect(await settleLadderPrizeClaims({ db, now: daysBefore(5) })).toEqual({ reminded: 1, forfeited: 0 });
    expect((await payoutData())?.claimRemindersSent).toEqual([150, 7]);
    expect(await titles()).toEqual(
      [titleOf("ladderPrizes.bankDetailsNeeded"), titleOf("ladderPrizes.claimReminder"), titleOf("ladderPrizes.claimReminder")].sort(),
    );

    expect(await settleLadderPrizeClaims({ db, now: deadline })).toEqual({ reminded: 0, forfeited: 1 });
    expect((await payoutData())?.cashStatus).toBe(LADDER_PRIZE_CASH_STATUS.FORFEITED);
    expect(await titles()).toContain(titleOf("ladderPrizes.claimForfeited"));
    expect(await readLadderPrizeCashWaiting({ db, userId: "u1" })).toEqual([]);

    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    expect(await sendAwaitingLadderPrizeCash({ db, stripe: fake.stripe, userId: "u1", now })).toBe(0);
    expect(await send()).toBe("nothing_due");
    expect(fake.transfers).toHaveLength(0);
  });

  it("starts the claim window of a prize from before it existed at the Terms that introduced it", async () => {
    await seedLadder();
    await seedPayout({
      cashStatus: LADDER_PRIZE_CASH_STATUS.AWAITING_ACCOUNT,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    });
    const [waiting] = await readLadderPrizeCashWaiting({ db, userId: "u1" });
    expect(new Date(waiting.claimDeadline!).toISOString()).toBe(
      getLadderPrizeClaimDeadline(new Date(`${TERMS_EFFECTIVE_DATE}T00:00:00Z`)).toISOString(),
    );
  });

  it("never pays twice, even when a retry runs after the transfer went through", async () => {
    await seedLadder();
    await seedPayout();
    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    expect(await send()).toBe("sent");
    expect(await send()).toBe("nothing_due");
    await ladderPrizePayoutRef(db, "L1", "tie1-u1").update({ cashSent: 0 });
    await db.doc("users/u1").update({ "profileDetail.cashWon": 0 });
    expect(await send()).toBe("sent");
    expect(fake.transfers).toHaveLength(1);
  });

  it("sends only the newly released cash after a review pays more", async () => {
    await seedLadder();
    await seedPayout({ status: LADDER_PRIZE_PAYOUT_STATUS.PART_PAID, paid: { cash: 100, cp: 0 } });
    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    await send();
    await ladderPrizePayoutRef(db, "L1", "tie1-u1").update({ status: LADDER_PRIZE_PAYOUT_STATUS.PAID, paid: { cash: 292, cp: 100 } });
    await send();
    expect(fake.transfers.map((transfer) => transfer.amount)).toEqual([10000, 19200]);
    expect(await cashWon()).toBe(292);
  });

  it("sends nothing for held, withheld or CP-only prizes", async () => {
    await seedLadder();
    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    await seedPayout({ status: LADDER_PRIZE_PAYOUT_STATUS.HELD, paid: { cash: 0, cp: 0 } });
    expect(await send()).toBe("nothing_due");
    await seedPayout({ status: LADDER_PRIZE_PAYOUT_STATUS.WITHHELD, paid: { cash: 0, cp: 0 } });
    expect(await send()).toBe("nothing_due");
    await seedPayout({ paid: { cash: 0, cp: 100 } });
    expect(await send()).toBe("nothing_due");
    expect(fake.transfers).toHaveLength(0);
  });

  it("marks a failed transfer for retry without counting it", async () => {
    await seedLadder();
    await seedPayout();
    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    fake.failTransfers = true;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await send()).toBe("failed");
    expect((await payoutData())?.cashStatus).toBe(LADDER_PRIZE_CASH_STATUS.FAILED);
    expect(await cashWon()).toBe(0);
    fake.failTransfers = false;
    expect(await send()).toBe("sent");
    expect(await cashWon()).toBe(292);
  });
});
