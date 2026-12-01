import * as admin from "firebase-admin";
import type Stripe from "stripe";
import { HttpsError } from "firebase-functions/v2/https";
import {
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_STATUS,
  LADDER_TYPE,
  REPORTS_COLLECTION,
} from "courtchamps-shared/types";
import type {
  Ladder,
  LadderEntryPayment,
  LadderEntryRefundReason,
  TeamStats,
} from "courtchamps-shared/types";
import {
  createRootTeam,
  getAccountStrikes,
  getLadderEntrantKey,
  getLadderEntryPrice,
  getLadderEntryRefundAmount,
  getLadderRegistrationBlock,
  getTeamRegistrationBlock,
  isCashLadder,
  normalizeLadderStatus,
  toMinorUnits,
} from "courtchamps-shared/helpers";
import type { AccountStrikeReport } from "courtchamps-shared/helpers";

import { ensureStripeCustomer } from "./paymentAccounts";
import { toStripeCurrency } from "./stripe";

type Db = admin.firestore.Firestore;

export const LADDER_ENTRY_PAYMENT_KIND = "ladderEntry";

/** A paid entry with no place this long after payment is refunded in full. */
export const UNJOINED_ENTRY_REFUND_MINUTES = 30;

const ladderRef = (db: Db, ladderId: string) => db.collection("ladders").doc(ladderId);

export const entryPaymentRef = (db: Db, ladderId: string, entrantKey: string) =>
  ladderRef(db, ladderId).collection(LADDER_ENTRY_PAYMENTS_COLLECTION).doc(entrantKey);

export const entrantRef = (db: Db, ladderId: string, entrantKey: string, doubles: boolean) =>
  ladderRef(db, ladderId)
    .collection(doubles ? "ladderTeams" : "ladderParticipants")
    .doc(entrantKey);

const isAccountBlocked = async (db: Db, userId: string, now: Date): Promise<boolean> => {
  const [profile, reports] = await Promise.all([
    db.collection("users").doc(userId).get(),
    db.collection(REPORTS_COLLECTION).where("target.userIds", "array-contains", userId).get(),
  ]);
  return getAccountStrikes({
    reports: reports.docs.map((report) => ({
      ...(report.data() as AccountStrikeReport),
      reportId: report.id,
    })),
    userId,
    now,
    liftedAt: profile.data()?.ladderBlockLiftedAt ?? null,
  }).blocked;
};

/** Who is entering: the player, or the doubles team the player belongs to. */
const resolveEntrant = async ({
  db,
  ladder,
  userId,
  teamId,
}: {
  db: Db;
  ladder: Ladder;
  userId: string;
  teamId?: string | null;
}): Promise<{ entrantKey: string; teamKey: string | null; playerIds: string[] }> => {
  if (ladder.ladderType !== LADDER_TYPE.DOUBLES) {
    return { entrantKey: userId, teamKey: null, playerIds: [userId] };
  }
  if (!teamId) throw new HttpsError("invalid-argument", "Choose a team to enter");
  const teamSnap = await db.collection("teams").doc(teamId).get();
  const team = teamSnap.exists ? ({ ...(teamSnap.data() as TeamStats), teamId } as TeamStats) : null;
  const block = getTeamRegistrationBlock(team);
  if (block || !team) throw new HttpsError("failed-precondition", block ?? "team_not_found");
  const playerIds = team.playerIds ?? [];
  if (!playerIds.includes(userId)) {
    throw new HttpsError("permission-denied", "You're not on this team");
  }
  const { teamKey } = createRootTeam({
    players: team.players ?? [],
    createdBy: team.createdBy ?? "",
    teamId,
  });
  return { entrantKey: getLadderEntrantKey({ userId, teamKey }), teamKey, playerIds };
};

const assertCanEnter = async ({
  db,
  ladder,
  ladderId,
  entrantKey,
  playerIds,
  now,
}: {
  db: Db;
  ladder: Ladder;
  ladderId: string;
  entrantKey: string;
  playerIds: string[];
  now: Date;
}): Promise<void> => {
  const block = getLadderRegistrationBlock(ladder, now.getTime());
  if (block) throw new HttpsError("failed-precondition", block);
  const doubles = ladder.ladderType === LADDER_TYPE.DOUBLES;
  if ((await entrantRef(db, ladderId, entrantKey, doubles).get()).exists) {
    throw new HttpsError("already-exists", "already_joined");
  }
  if (doubles) {
    const claims = await db.getAll(
      ...playerIds.map((id) => ladderRef(db, ladderId).collection("ladderMembers").doc(id)),
    );
    if (claims.some((claim) => claim.exists && claim.data()?.teamKey !== entrantKey)) {
      throw new HttpsError("failed-precondition", "member_conflict");
    }
  }
  const blocked = await Promise.all(playerIds.map((id) => isAccountBlocked(db, id, now)));
  if (blocked.some(Boolean)) throw new HttpsError("permission-denied", "account_blocked");
};

export interface LadderEntryPaymentSheet {
  alreadyPaid: boolean;
  entrantKey: string;
  paymentIntentClientSecret?: string;
  customerId?: string;
  customerEphemeralKeySecret?: string;
  total: number;
  currencyType: string;
}

/**
 * Checks the player (or their team) may enter a paid ladder and opens a
 * payment for the entry fee plus the platform fee. The place itself is taken
 * by the existing join, which the rules allow only once this payment is paid.
 */
export const openLadderEntryPayment = async ({
  db,
  stripe,
  userId,
  ladderId,
  teamId,
  now,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  ladderId: string;
  teamId?: string | null;
  now: Date;
}): Promise<LadderEntryPaymentSheet> => {
  const ladderSnap = await ladderRef(db, ladderId).get();
  if (!ladderSnap.exists) throw new HttpsError("not-found", "Ladder not found");
  const ladder = { ...(ladderSnap.data() as Ladder), ladderId };
  if (!isCashLadder(ladder)) throw new HttpsError("failed-precondition", "This ladder is free to enter");

  const { entrantKey, teamKey, playerIds } = await resolveEntrant({ db, ladder, userId, teamId });
  const { entryFee, platformFee, total } = getLadderEntryPrice(ladder.entryFee);
  const currencyType = ladder.currencyType || "GBP";
  const paymentRef = entryPaymentRef(db, ladderId, entrantKey);
  const existing = (await paymentRef.get()).data() as LadderEntryPayment | undefined;
  if (existing?.status === LADDER_ENTRY_PAYMENT_STATUS.PAID) {
    return { alreadyPaid: true, entrantKey, total: existing.total, currencyType };
  }

  await assertCanEnter({ db, ladder, ladderId, entrantKey, playerIds, now });

  const customerId = await ensureStripeCustomer({ db, stripe, userId });
  const reusable =
    existing?.status === LADDER_ENTRY_PAYMENT_STATUS.PENDING &&
    existing.payerId === userId &&
    existing.total === total
      ? await stripe.paymentIntents.retrieve(existing.paymentIntentId)
      : null;
  const paymentIntent =
    reusable && ["requires_payment_method", "requires_confirmation", "requires_action"].includes(reusable.status)
      ? reusable
      : await stripe.paymentIntents.create({
          amount: toMinorUnits(total),
          currency: toStripeCurrency(currencyType),
          customer: customerId,
          automatic_payment_methods: { enabled: true },
          description: `Entry to ${ladder.name ?? "a ladder"}`,
          metadata: { kind: LADDER_ENTRY_PAYMENT_KIND, ladderId, entrantKey, payerId: userId },
        });
  const ephemeralKey = await stripe.ephemeralKeys.create(
    { customer: customerId },
    { apiVersion: stripe.getApiField("version") as string },
  );

  const payment: LadderEntryPayment = {
    entrantKey,
    ladderId,
    payerId: userId,
    playerIds,
    teamKey,
    entryFee,
    platformFee,
    total,
    currencyType,
    status: LADDER_ENTRY_PAYMENT_STATUS.PENDING,
    paymentIntentId: paymentIntent.id,
    refundedAmount: null,
    refundReason: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    paidAt: null,
    joinedAt: null,
    refundedAt: null,
  };
  await paymentRef.set(payment);

  return {
    alreadyPaid: false,
    entrantKey,
    paymentIntentClientSecret: paymentIntent.client_secret ?? undefined,
    customerId,
    customerEphemeralKeySecret: ephemeralKey.secret,
    total,
    currencyType,
  };
};

/** Records what Stripe says happened to an entry payment. */
export const recordLadderEntryPaymentIntent = async ({
  db,
  paymentIntent,
  now,
}: {
  db: Db;
  paymentIntent: Stripe.PaymentIntent;
  now: Date;
}): Promise<LadderEntryPayment | null> => {
  const { kind, ladderId, entrantKey } = paymentIntent.metadata ?? {};
  if (kind !== LADDER_ENTRY_PAYMENT_KIND || !ladderId || !entrantKey) return null;
  const paymentRef = entryPaymentRef(db, ladderId, entrantKey);
  return db.runTransaction(async (transaction) => {
    const snap = await transaction.get(paymentRef);
    if (!snap.exists) return null;
    const payment = snap.data() as LadderEntryPayment;
    if (payment.paymentIntentId !== paymentIntent.id) return payment;
    if (payment.status === LADDER_ENTRY_PAYMENT_STATUS.PAID || payment.status === LADDER_ENTRY_PAYMENT_STATUS.REFUNDED) {
      return payment;
    }
    const status =
      paymentIntent.status === "succeeded"
        ? LADDER_ENTRY_PAYMENT_STATUS.PAID
        : paymentIntent.status === "canceled" || paymentIntent.last_payment_error
          ? LADDER_ENTRY_PAYMENT_STATUS.FAILED
          : payment.status;
    if (status === payment.status) return payment;
    const update = {
      status,
      updatedAt: now,
      ...(status === LADDER_ENTRY_PAYMENT_STATUS.PAID ? { paidAt: now } : {}),
    };
    transaction.update(paymentRef, update);
    return { ...payment, ...update };
  });
};

/** Refunds an entry payment once; the amount depends on why (see getLadderEntryRefundAmount). */
export const refundLadderEntryPayment = async ({
  db,
  stripe,
  ladderId,
  entrantKey,
  reason,
  now,
}: {
  db: Db;
  stripe: Stripe;
  ladderId: string;
  entrantKey: string;
  reason: LadderEntryRefundReason;
  now: Date;
}): Promise<number> => {
  const paymentRef = entryPaymentRef(db, ladderId, entrantKey);
  const payment = (await paymentRef.get()).data() as LadderEntryPayment | undefined;
  if (payment?.status !== LADDER_ENTRY_PAYMENT_STATUS.PAID) return 0;
  const amount = getLadderEntryRefundAmount(payment, reason);
  await stripe.refunds.create(
    {
      payment_intent: payment.paymentIntentId,
      amount: toMinorUnits(amount),
      metadata: { kind: LADDER_ENTRY_PAYMENT_KIND, ladderId, entrantKey, reason },
    },
    { idempotencyKey: `refund-${payment.paymentIntentId}` },
  );
  await paymentRef.update({
    status: LADDER_ENTRY_PAYMENT_STATUS.REFUNDED,
    refundedAmount: amount,
    refundReason: reason,
    refundedAt: now,
    updatedAt: now,
  });
  return amount;
};

/**
 * Refunds a player (or team) who paid but no longer holds a place: in full if
 * they never got one, the entry fee only if they left while leaving was open.
 */
export const refundLadderEntryWithoutPlace = async ({
  db,
  stripe,
  userId,
  ladderId,
  entrantKey,
  now,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  ladderId: string;
  entrantKey: string;
  now: Date;
}): Promise<{ refunded: number }> => {
  const [ladderSnap, paymentSnap] = await Promise.all([
    ladderRef(db, ladderId).get(),
    entryPaymentRef(db, ladderId, entrantKey).get(),
  ]);
  const ladder = ladderSnap.data() as Ladder | undefined;
  const payment = paymentSnap.data() as LadderEntryPayment | undefined;
  if (!ladder || !payment) throw new HttpsError("not-found", "No entry payment found");
  if (!payment.playerIds.includes(userId)) throw new HttpsError("permission-denied", "Not your entry");
  if (payment.status !== LADDER_ENTRY_PAYMENT_STATUS.PAID) return { refunded: 0 };
  const doubles = ladder.ladderType === LADDER_TYPE.DOUBLES;
  if ((await entrantRef(db, ladderId, entrantKey, doubles).get()).exists) {
    throw new HttpsError("failed-precondition", "still_joined");
  }
  if (payment.joinedAt && normalizeLadderStatus(ladder.status) !== LADDER_STATUS.REGISTRATION_OPEN) {
    throw new HttpsError("failed-precondition", "registration_closed");
  }
  const reason = payment.joinedAt
    ? LADDER_ENTRY_REFUND_REASON.LEFT_BEFORE_FIRST_MATCH
    : LADDER_ENTRY_REFUND_REASON.NOT_JOINED;
  return { refunded: await refundLadderEntryPayment({ db, stripe, ladderId, entrantKey, reason, now }) };
};
