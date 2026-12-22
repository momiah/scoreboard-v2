import * as admin from "firebase-admin";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { onDocumentCreated, onDocumentDeleted, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import type Stripe from "stripe";
import { COURT_CHAMPS_SITE_URL } from "courtchamps-shared/helpers";
import {
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_PRIZE_CASH_STATUS,
  LADDER_PRIZE_PAYOUTS_COLLECTION,
} from "courtchamps-shared/types";
import type { LadderEntryPayment, LadderPrizePayout } from "courtchamps-shared/types";

import { ensureStripeConnectedAccount, readPaymentAccount, recordConnectedAccount } from "./paymentAccounts";
import {
  entryPaymentRef,
  openLadderEntryPayment,
  readEntrantPayments,
  readLadderTeamEntry,
  readLadderPaymentHistory,
  readPendingLadderTeamShares,
  ladderEntryFailureReason,
  recordLadderEntryPaymentIntent,
  refundLadderEntryWithoutPlace,
  refundLeftLadderEntry,
  remindLadderTeamPartner,
  withdrawLadderTeamEntry,
} from "./ladderEntryPayments";
import {
  getLadderPrizeCashDue,
  readLadderPrizeCashWaiting,
  sendAwaitingLadderPrizeCash,
  sendLadderPrizeCash,
  settleLadderPrizeClaims,
} from "./ladderPrizeCash";
import { STRIPE_CONNECT_WEBHOOK_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, getStripe, requireStripe } from "./stripe";
import { refundCancelledLadderEntries, refundUnjoinedLadderEntries } from "./settleLadderPayments";

const db = () => admin.firestore();

const requireUser = (request: { auth?: { uid: string } }): string => {
  const userId = request.auth?.uid;
  if (!userId) throw new HttpsError("unauthenticated", "Sign in first");
  return userId;
};

const requireString = (value: unknown, name: string): string => {
  if (typeof value !== "string" || !value) throw new HttpsError("invalid-argument", `${name} is required`);
  return value;
};

/** Opens the payment sheet for a paid ladder's entry fee. */
export const createLadderEntryPayment = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown; teamId?: unknown };
  return openLadderEntryPayment({
    db: db(),
    stripe: requireStripe(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    teamId: typeof data.teamId === "string" ? data.teamId : null,
    now: new Date(),
  });
});

/** Called once the payment sheet succeeds, so the join need not wait for the webhook. */
export const confirmLadderEntryPayment = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown };
  const ladderId = requireString(data.ladderId, "ladderId");
  const payment = (await entryPaymentRef(db(), ladderId, userId).get()).data() as LadderEntryPayment | undefined;
  if (!payment) throw new HttpsError("not-found", "No entry payment found");
  const stripe = requireStripe();
  const recorded = await recordLadderEntryPaymentIntent({
    db: db(),
    stripe,
    paymentIntent: await stripe.paymentIntents.retrieve(payment.paymentIntentId),
    now: new Date(),
  });
  const status = recorded?.status ?? payment.status;
  const reason =
    status === LADDER_ENTRY_PAYMENT_STATUS.FAILED
      ? ladderEntryFailureReason(await stripe.paymentIntents.retrieve(payment.paymentIntentId))
      : null;
  return { status, reason };
});

/** Refunds an entry that no longer holds a place: after leaving, or a join that never happened. */
export const refundLadderEntry = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown };
  return refundLadderEntryWithoutPlace({
    db: db(),
    stripe: requireStripe(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    now: new Date(),
  });
});

/** Doubles, before the partner has paid: the player who paid cancels, or the partner declines. */
export const withdrawLadderTeamEntryPayment = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown; teamKey?: unknown };
  return withdrawLadderTeamEntry({
    db: db(),
    stripe: requireStripe(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    teamKey: requireString(data.teamKey, "teamKey"),
    now: new Date(),
  });
});

/** Doubles: where the caller's team entry stands (who has paid), or null. */
export const getLadderTeamEntry = onCall(async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown };
  return readLadderTeamEntry({ db: db(), userId, ladderId: requireString(data.ladderId, "ladderId") });
});

/** Doubles: every open ladder where the caller's partner has paid and the caller still owes a share. */
export const getPendingLadderTeamShares = onCall(async (request) =>
  readPendingLadderTeamShares({ db: db(), userId: requireUser(request) }),
);

/** The caller's ladder entry payments (paid, refunded, failed), newest first. */
export const getLadderPaymentHistory = onCall(async (request) =>
  readLadderPaymentHistory({ db: db(), userId: requireUser(request) }),
);

/** Doubles: reminds the partner to pay their share. */
export const remindLadderTeamPartnerToPay = onCall(async (request) => {
  const userId = requireUser(request);
  const data = (request.data ?? {}) as { ladderId?: unknown; teamKey?: unknown };
  return remindLadderTeamPartner({
    db: db(),
    userId,
    ladderId: requireString(data.ladderId, "ladderId"),
    teamKey: requireString(data.teamKey, "teamKey"),
    now: new Date(),
  });
});

export const PRIZE_BANK_RETURN_URL = `${COURT_CHAMPS_SITE_URL}/payouts/return`;
export const PRIZE_BANK_REFRESH_URL = `${COURT_CHAMPS_SITE_URL}/payouts/refresh`;

/** A Stripe-hosted link where the player adds (or updates) the bank account prizes are paid to. */
export const createPrizeBankLink = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const stripe = requireStripe();
  const profile = (await db().collection("users").doc(userId).get()).data();
  const country = (profile?.location?.countryCode as string | undefined)?.toUpperCase() || "GB";
  const accountId = await ensureStripeConnectedAccount({ db: db(), stripe, userId, country });
  const account = await readPaymentAccount(db(), userId);
  if (account?.payoutsEnabled) {
    const login = await stripe.accounts.createLoginLink(accountId);
    return { url: login.url, payoutsEnabled: true };
  }
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    return_url: PRIZE_BANK_RETURN_URL,
    refresh_url: PRIZE_BANK_REFRESH_URL,
  });
  return { url: link.url, payoutsEnabled: false };
});

const refreshConnectedAccount = async (stripe: Stripe, account: Stripe.Account): Promise<boolean> => {
  const recorded = await recordConnectedAccount({ db: db(), account });
  if (recorded?.payoutsEnabled) {
    await sendAwaitingLadderPrizeCash({ db: db(), stripe, userId: recorded.userId, now: new Date() });
  }
  return recorded?.payoutsEnabled ?? false;
};

/** Prize cash the player has won that is still waiting to reach their bank. */
export const getPrizeCashWaiting = onCall(async (request) => {
  const userId = requireUser(request);
  return { items: await readLadderPrizeCashWaiting({ db: db(), userId }) };
});

/** Called when the player comes back from the bank details page. */
export const refreshPrizeBankAccount = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const userId = requireUser(request);
  const stripe = requireStripe();
  const account = await readPaymentAccount(db(), userId);
  if (!account?.stripeAccountId) return { payoutsEnabled: false };
  return { payoutsEnabled: await refreshConnectedAccount(stripe, await stripe.accounts.retrieve(account.stripeAccountId)) };
});

const verifyStripeEvent = (stripe: Stripe, body: Buffer, signature: string): Stripe.Event => {
  const secrets = [STRIPE_WEBHOOK_SECRET.value(), STRIPE_CONNECT_WEBHOOK_SECRET.value()].filter((secret) =>
    secret?.startsWith("whsec_"),
  );
  for (const secret of secrets) {
    try {
      return stripe.webhooks.constructEvent(body, signature, secret);
    } catch {
      continue;
    }
  }
  throw new Error("Stripe signature did not verify");
};

/** Stripe events: entry payments succeeding or failing, and players' bank accounts being verified. */
export const stripeWebhook = onRequest(
  { secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_CONNECT_WEBHOOK_SECRET] },
  async (req, res) => {
    const stripe = getStripe();
    const signature = req.header("stripe-signature");
    if (!stripe || !signature) {
      res.status(400).send("Not configured");
      return;
    }
    let event: Stripe.Event;
    try {
      event = verifyStripeEvent(stripe, req.rawBody, signature);
    } catch (error) {
      console.error("💳 Stripe webhook rejected:", error);
      res.status(400).send("Bad signature");
      return;
    }
    switch (event.type) {
      case "payment_intent.amount_capturable_updated":
      case "payment_intent.succeeded":
      case "payment_intent.payment_failed":
      case "payment_intent.canceled":
        await recordLadderEntryPaymentIntent({ db: db(), stripe, paymentIntent: event.data.object, now: new Date() });
        break;
      case "account.updated":
        await refreshConnectedAccount(stripe, event.data.object);
        break;
      default:
        break;
    }
    res.status(200).send({ received: true });
  },
);

/** Sends cash whenever a prize payout is credited with more than has reached the player's bank. */
export const onLadderPrizePayoutWritten = onDocumentWritten(
  { document: `ladders/{ladderId}/${LADDER_PRIZE_PAYOUTS_COLLECTION}/{payoutId}`, secrets: [STRIPE_SECRET_KEY] },
  async (event) => {
    const before = event.data?.before.data() as LadderPrizePayout | undefined;
    const after = event.data?.after.data() as LadderPrizePayout | undefined;
    if (!after || !getLadderPrizeCashDue(after)) return;
    if (before && before.paid?.cash === after.paid?.cash && before.status === after.status) return;
    await sendLadderPrizeCash({ db: db(), stripe: getStripe(), payoutRef: event.data!.after.ref, now: new Date() });
  },
);

/** Marks every paid share of an entrant (both partners in doubles) as having taken its place. */
const markEntryJoined = async (ladderId: string, entrantKey: string): Promise<void> => {
  const now = new Date();
  const payments = await readEntrantPayments(db(), ladderId, entrantKey);
  await Promise.all(
    payments
      .filter((payment) => !payment.joinedAt)
      .map((payment) => entryPaymentRef(db(), ladderId, payment.payerId).update({ joinedAt: now, updatedAt: now })),
  );
};

/** Marks a paid entry as having taken its place, so leaving later keeps the platform fee. */
export const onLadderParticipantJoined = onDocumentCreated(
  "ladders/{ladderId}/ladderParticipants/{userId}",
  async (event) => markEntryJoined(event.params.ladderId, event.params.userId),
);

export const onLadderTeamJoined = onDocumentCreated(
  "ladders/{ladderId}/ladderTeams/{teamKey}",
  async (event) => markEntryJoined(event.params.ladderId, event.params.teamKey),
);

const refundOnLeave = async (ladderId: string, entrantKey: string): Promise<void> => {
  const stripe = getStripe();
  if (!stripe) return;
  await refundLeftLadderEntry({ db: db(), stripe, ladderId, entrantKey, now: new Date() });
};

/** Refunds a paid entry that left during registration, even if the app never asks. */
export const onLadderParticipantLeft = onDocumentDeleted(
  { document: "ladders/{ladderId}/ladderParticipants/{userId}", secrets: [STRIPE_SECRET_KEY] },
  async (event) => refundOnLeave(event.params.ladderId, event.params.userId),
);

export const onLadderTeamLeft = onDocumentDeleted(
  { document: "ladders/{ladderId}/ladderTeams/{teamKey}", secrets: [STRIPE_SECRET_KEY] },
  async (event) => refundOnLeave(event.params.ladderId, event.params.teamKey),
);

/**
 * Hourly: reminds winners without bank details and forfeits prizes past the
 * claim window, refunds cancelled ladders' entries and paid entries that never
 * took a place, and retries prize transfers that failed.
 */
export const settleLadderPayments = onSchedule(
  { schedule: "every 60 minutes", timeoutSeconds: 540, secrets: [STRIPE_SECRET_KEY] },
  async () => {
    const now = new Date();
    const claims = await settleLadderPrizeClaims({ db: db(), now });
    console.log(`💸 Prize claims: ${claims.reminded} reminded, ${claims.forfeited} forfeited.`);
    const stripe = getStripe();
    if (!stripe) return;
    const cancelled = await refundCancelledLadderEntries({ db: db(), stripe, now });
    const unjoined = await refundUnjoinedLadderEntries({ db: db(), stripe, now });
    const failed = await db()
      .collectionGroup(LADDER_PRIZE_PAYOUTS_COLLECTION)
      .where("cashStatus", "==", LADDER_PRIZE_CASH_STATUS.FAILED)
      .get();
    let retried = 0;
    for (const doc of failed.docs) {
      if ((await sendLadderPrizeCash({ db: db(), stripe, payoutRef: doc.ref, now })) === "sent") retried += 1;
    }
    console.log(
      `💳 settleLadderPayments: ${cancelled} cancelled-ladder refunds, ${unjoined} unjoined refunds, ${retried} prize transfers retried.`,
    );
  },
);
