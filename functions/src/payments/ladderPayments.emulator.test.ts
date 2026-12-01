import * as admin from "firebase-admin";
import type Stripe from "stripe";
import {
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUT_STATUS,
  LADDER_STATUS,
  LADDER_TYPE,
  REPORT_REASONS,
  REPORT_STATUS,
} from "courtchamps-shared/types";
import { createRootTeam, getLadderEntryPrice, toMinorUnits } from "courtchamps-shared/helpers";

const PROJECT_ID = "demo-courtchamps";

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Run these tests with `npm run test:emulator` so the Firestore emulator is running.");
}

if (admin.apps.length === 0) admin.initializeApp({ projectId: PROJECT_ID });

import {
  openLadderEntryPayment,
  recordLadderEntryPaymentIntent,
  refundLadderEntryWithoutPlace,
} from "./ladderEntryPayments";
import { sendAwaitingLadderPrizeCash, sendLadderPrizeCash, ladderPrizePayoutRef } from "./ladderPrizeCash";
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
}

const fakeStripe = (): FakeStripe => {
  const fake: FakeStripe = { stripe: null as unknown as Stripe, intents: new Map(), refunds: [], transfers: [], failTransfers: false };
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
          metadata: params.metadata,
        } as unknown as Stripe.PaymentIntent;
        fake.intents.set(intent.id, intent);
        return intent;
      },
      retrieve: async (id: string) => fake.intents.get(id),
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

  it("keys a doubles entry by team and lets either player pay once for both", async () => {
    await seedLadder({ ladderType: LADDER_TYPE.DOUBLES });
    const players = [
      { userId: "u1", username: "one" },
      { userId: "u2", username: "two" },
    ];
    await db.doc("teams/T1").set({ players, playerIds: ["u1", "u2"], createdBy: "u1", status: "active" });
    const { teamKey } = createRootTeam({ players: players as never, createdBy: "u1", teamId: "T1" });
    const sheet = await open({ userId: "u2", teamId: "T1" });
    expect(sheet.entrantKey).toBe(teamKey);
    expect(await payment(teamKey)).toMatchObject({ payerId: "u2", playerIds: ["u1", "u2"], teamKey });
    await expect(open({ userId: "u3", teamId: "T1" })).rejects.toThrow("not on this team");
  });

  it("marks the payment paid only when Stripe says it succeeded, once", async () => {
    await seedLadder();
    await open();
    const [id] = [...fake.intents.keys()];
    await recordLadderEntryPaymentIntent({ db, paymentIntent: fake.intents.get(id)!, now });
    expect((await payment())?.status).toBe(LADDER_ENTRY_PAYMENT_STATUS.PENDING);
    await recordLadderEntryPaymentIntent({ db, paymentIntent: succeed(fake, id), now });
    expect(await payment()).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.PAID });
    expect(await open()).toMatchObject({ alreadyPaid: true });
  });
});

const paidEntry = async (over: Record<string, unknown> = {}) => {
  await open();
  const [id] = [...fake.intents.keys()];
  await recordLadderEntryPaymentIntent({ db, paymentIntent: succeed(fake, id), now });
  if (Object.keys(over).length) await db.doc("ladders/L1/entryPayments/u1").update(over);
  return id;
};

describe("refunds", () => {
  it("refunds everything when a paid entry never got its place", async () => {
    await seedLadder();
    const id = await paidEntry();
    expect(await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", entrantKey: "u1", now })).toEqual({ refunded: TOTAL });
    expect(fake.refunds).toEqual([expect.objectContaining({ payment_intent: id, amount: toMinorUnits(TOTAL) })]);
    expect(await payment()).toMatchObject({ status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED, refundReason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED });
  });

  it("keeps the platform fee when a player leaves before their first match", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    const result = await refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", entrantKey: "u1", now });
    expect(result).toEqual({ refunded: ENTRY_FEE });
    expect(fake.refunds[0].amount).toBe(toMinorUnits(ENTRY_FEE));
  });

  it("refuses while the player still holds the place, or after registration closed", async () => {
    await seedLadder();
    await paidEntry({ joinedAt: now });
    await db.doc("ladders/L1/ladderParticipants/u1").set({ userId: "u1" });
    await expect(
      refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", entrantKey: "u1", now }),
    ).rejects.toThrow("still_joined");
    await db.doc("ladders/L1/ladderParticipants/u1").delete();
    await db.doc("ladders/L1").update({ status: LADDER_STATUS.REGISTRATION_CLOSED });
    await expect(
      refundLadderEntryWithoutPlace({ db, stripe: fake.stripe, userId: "u1", ladderId: "L1", entrantKey: "u1", now }),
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

describe("unjoined sweep", () => {
  it("refunds in full an entry paid over the grace period ago that never took its place", async () => {
    await seedLadder();
    await paidEntry({ paidAt: new Date(now.getTime() - 31 * 60 * 1000) });
    expect(await refundUnjoinedLadderEntries({ db, stripe: fake.stripe, now })).toBe(1);
    expect(fake.refunds).toEqual([expect.objectContaining({ amount: toMinorUnits(TOTAL) })]);
    expect(await payment()).toMatchObject({ refundReason: LADDER_ENTRY_REFUND_REASON.NOT_JOINED });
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
    expect(notifications.docs.map((doc) => doc.data().title)).toEqual(["Add your bank details"]);

    await db.doc("paymentAccounts/u1").set({ userId: "u1", stripeAccountId: "acct_1", payoutsEnabled: true });
    expect(await sendAwaitingLadderPrizeCash({ db, stripe: fake.stripe, userId: "u1", now })).toBe(1);
    expect(fake.transfers).toEqual([expect.objectContaining({ amount: 29200, currency: "gbp", destination: "acct_1" })]);
    expect(await payoutData()).toMatchObject({ cashSent: 292, cashStatus: LADDER_PRIZE_CASH_STATUS.SENT });
    expect(await cashWon()).toBe(292);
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
