import * as admin from "firebase-admin";
import type Stripe from "stripe";
import { HttpsError } from "firebase-functions/v2/https";
import {
  LADDER_ENTRY_CARDS_COLLECTION,
  LADDER_ENTRY_FAILURE_REASON,
  LADDER_ENTRY_PAYMENTS_COLLECTION,
  LADDER_ENTRY_PAYMENT_STATUS,
  LADDER_ENTRY_REFUND_REASON,
  LADDER_STATUS,
  LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
  LADDER_TEAM_ENTRY_STATUS,
  LADDER_TYPE,
  REPORTS_COLLECTION,
} from "courtchamps-shared/types";
import type {
  Ladder,
  LadderEntryCardClaim,
  LadderEntryFailureReason,
  LadderEntryPayment,
  LadderEntryRefundReason,
  LadderTeamEntryStatus,
  TeamStats,
} from "courtchamps-shared/types";
import {
  createRootTeam,
  getAccountStrikes,
  formatCurrency,
  getLadderEntrantKey,
  getLadderEntryRefundAmount,
  getLadderEntryShare,
  getLadderRegistrationBlock,
  getLadderTeamEntryStatus,
  getTeamRegistrationBlock,
  isCashLadder,
  normalizeLadderStatus,
  toMinorUnits,
} from "courtchamps-shared/helpers";
import type { AccountStrikeReport } from "courtchamps-shared/helpers";

import { notifyLadderPlayers } from "../helpers/notifyLadderPlayers";
import { ensureStripeCustomer } from "./paymentAccounts";
import { toStripeCurrency } from "./stripe";

type Db = admin.firestore.Firestore;

export const LADDER_ENTRY_PAYMENT_KIND = "ladderEntry";

/** A paid entry with no place this long after its last share was paid is refunded in full. */
export const UNJOINED_ENTRY_REFUND_MINUTES = 30;

/** How often a player may remind their partner to pay their share. */
export const PARTNER_REMINDER_MINUTES = 60;

const ladderRef = (db: Db, ladderId: string) => db.collection("ladders").doc(ladderId);

/** Each player's own payment, in singles and doubles alike. */
export const entryPaymentRef = (db: Db, ladderId: string, userId: string) =>
  ladderRef(db, ladderId).collection(LADDER_ENTRY_PAYMENTS_COLLECTION).doc(userId);

const readPayments = async (db: Db, ladderId: string, userIds: string[]): Promise<LadderEntryPayment[]> =>
  (await db.getAll(...userIds.map((userId) => entryPaymentRef(db, ladderId, userId))))
    .filter((snap) => snap.exists)
    .map((snap) => snap.data() as LadderEntryPayment);

/** Every paid share of one place: the player's payment in singles, both partners' in doubles. */
export const readEntrantPayments = async (
  db: Db,
  ladderId: string,
  entrantKey: string,
): Promise<LadderEntryPayment[]> =>
  (
    await ladderRef(db, ladderId)
      .collection(LADDER_ENTRY_PAYMENTS_COLLECTION)
      .where("entrantKey", "==", entrantKey)
      .get()
  ).docs.map((doc) => doc.data() as LadderEntryPayment);

const teamEntryStatus = (payment: LadderEntryPayment, payments: LadderEntryPayment[]) =>
  getLadderTeamEntryStatus({ teamKey: payment.teamKey ?? "", playerIds: payment.playerIds, payments });

const entryCardRef = (db: Db, ladderId: string, fingerprint: string) =>
  ladderRef(db, ladderId).collection(LADDER_ENTRY_CARDS_COLLECTION).doc(fingerprint);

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
}): Promise<{ entrantKey: string; teamKey: string | null; teamId: string | null; playerIds: string[] }> => {
  if (ladder.ladderType !== LADDER_TYPE.DOUBLES) {
    return { entrantKey: userId, teamKey: null, teamId: null, playerIds: [userId] };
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
  return { entrantKey: getLadderEntrantKey({ userId, teamKey }), teamKey, teamId, playerIds };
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
  /** What this player pays: in doubles, their own share of the team's entry. */
  total: number;
  currencyType: string;
}

/**
 * Checks the player (or their team) may enter a paid ladder and opens a
 * payment for the player's entry fee plus the platform fee. In doubles each
 * partner pays their own share (getLadderEntryShare). The place itself is
 * taken by the existing join, which the rules allow only once every player's
 * payment is paid.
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

  const { entrantKey, teamKey, playerIds, ...entrant } = await resolveEntrant({ db, ladder, userId, teamId });
  const { entryFee, platformFee, total } = getLadderEntryShare({ entryFee: ladder.entryFee, playerIds, userId });
  const currencyType = ladder.currencyType || "GBP";
  const paymentRef = entryPaymentRef(db, ladderId, userId);
  const existing = (await paymentRef.get()).data() as LadderEntryPayment | undefined;
  if (existing?.status === LADDER_ENTRY_PAYMENT_STATUS.PAID) {
    if (existing.entrantKey !== entrantKey) {
      throw new HttpsError("failed-precondition", "paid_for_another_team");
    }
    return { alreadyPaid: true, entrantKey, total: existing.total, currencyType };
  }

  await assertCanEnter({ db, ladder, ladderId, entrantKey, playerIds, now });

  const customerId = await ensureStripeCustomer({ db, stripe, userId });
  const unpaid =
    existing?.status === LADDER_ENTRY_PAYMENT_STATUS.PENDING &&
    existing.entrantKey === entrantKey &&
    existing.total === total
      ? await stripe.paymentIntents.retrieve(existing.paymentIntentId)
      : null;
  if (unpaid?.status === "requires_capture") {
    const settled = await recordLadderEntryPaymentIntent({ db, stripe, paymentIntent: unpaid, now });
    if (settled?.status === LADDER_ENTRY_PAYMENT_STATUS.PAID) {
      return { alreadyPaid: true, entrantKey, total: settled.total, currencyType };
    }
  }
  const reusable = unpaid?.status === "requires_capture" ? null : unpaid;
  const paymentIntent =
    reusable && ["requires_payment_method", "requires_confirmation", "requires_action"].includes(reusable.status)
      ? reusable
      : await stripe.paymentIntents.create({
          amount: toMinorUnits(total),
          currency: toStripeCurrency(currencyType),
          customer: customerId,
          automatic_payment_methods: { enabled: true },
          capture_method: "manual",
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
    teamId: entrant.teamId,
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
    partnerRemindedAt: null,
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

const playerName = async (db: Db, userId: string): Promise<string> => {
  const user = (await db.collection("users").doc(userId).get()).data();
  return user?.firstName || user?.username || "Your partner";
};

/** Asks a doubles partner who hasn't paid yet to pay their share. */
const notifyPartnersToPay = async ({
  db,
  payment,
  unpaidPlayerIds,
  remindedAt,
}: {
  db: Db;
  payment: LadderEntryPayment;
  unpaidPlayerIds: string[];
  remindedAt?: Date;
}): Promise<void> => {
  const [ladder, name] = await Promise.all([
    ladderRef(db, payment.ladderId).get().then((snap) => snap.data() as Ladder | undefined),
    playerName(db, payment.payerId),
  ]);
  const ladderName = ladder?.name ?? "the ladder";
  await notifyLadderPlayers({
    userIds: unpaidPlayerIds,
    ladder: { ladderId: payment.ladderId },
    kind: remindedAt
      ? `team-entry-reminder-${payment.paymentIntentId}-${remindedAt.getTime()}`
      : `team-entry-${payment.paymentIntentId}`,
    key: remindedAt ? "ladderEntry.partnerReminder" : "ladderEntry.partnerPaid",
    vars: { partner: name, ladder: ladderName },
    tab: "Summary",
    data: {
      action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION,
      teamKey: payment.teamKey,
      teamId: payment.teamId ?? null,
    },
  });
};

const cardFingerprint = async (stripe: Stripe, paymentIntent: Stripe.PaymentIntent): Promise<string | null> => {
  const method = paymentIntent.payment_method;
  if (!method) return null;
  const paymentMethod = typeof method === "string" ? await stripe.paymentMethods.retrieve(method) : method;
  return paymentMethod.card?.fingerprint ?? null;
};

/**
 * Claims the card for this entry, unless it already paid for another entrant
 * in the ladder whose payment still stands. Partners paying for the same
 * doubles team, and the same player paying again, share a card freely.
 */
const claimEntryCard = async ({
  db,
  payment,
  fingerprint,
  now,
}: {
  db: Db;
  payment: LadderEntryPayment;
  fingerprint: string;
  now: Date;
}): Promise<boolean> =>
  db.runTransaction(async (transaction) => {
    const cardRef = entryCardRef(db, payment.ladderId, fingerprint);
    const claim = (await transaction.get(cardRef)).data() as LadderEntryCardClaim | undefined;
    if (claim && claim.entrantKey !== payment.entrantKey) {
      const holder = (
        await transaction.get(entryPaymentRef(db, payment.ladderId, claim.payerId))
      ).data() as LadderEntryPayment | undefined;
      const stands =
        holder?.entrantKey === claim.entrantKey &&
        holder.paymentIntentId === claim.paymentIntentId &&
        (holder.status === LADDER_ENTRY_PAYMENT_STATUS.PAID || holder.status === LADDER_ENTRY_PAYMENT_STATUS.PENDING);
      if (stands) return false;
    }
    const claimed: LadderEntryCardClaim = {
      payerId: payment.payerId,
      entrantKey: payment.entrantKey,
      paymentIntentId: payment.paymentIntentId,
      claimedAt: now,
    };
    transaction.set(cardRef, claimed);
    return true;
  });

/**
 * Entry payments are only held when the sheet succeeds. Charges the hold, or
 * releases it without charging when the card already paid for another entry.
 */
const settleHeldEntryPayment = async ({
  db,
  stripe,
  paymentIntent,
  now,
}: {
  db: Db;
  stripe: Stripe;
  paymentIntent: Stripe.PaymentIntent;
  now: Date;
}): Promise<Stripe.PaymentIntent> => {
  const { ladderId, payerId } = paymentIntent.metadata ?? {};
  const payment = (await entryPaymentRef(db, ladderId, payerId).get()).data() as LadderEntryPayment | undefined;
  if (
    !payment ||
    payment.paymentIntentId !== paymentIntent.id ||
    payment.status !== LADDER_ENTRY_PAYMENT_STATUS.PENDING
  ) {
    return paymentIntent;
  }
  const fingerprint = await cardFingerprint(stripe, paymentIntent);
  if (fingerprint && !(await claimEntryCard({ db, payment, fingerprint, now }))) {
    return stripe.paymentIntents.cancel(
      paymentIntent.id,
      { cancellation_reason: "duplicate" },
      { idempotencyKey: `entry-card-release-${paymentIntent.id}` },
    );
  }
  return stripe.paymentIntents.capture(paymentIntent.id, {}, { idempotencyKey: `entry-capture-${paymentIntent.id}` });
};

/** The reason an entry payment failed that the player can act on, if any. */
export const ladderEntryFailureReason = (paymentIntent: Stripe.PaymentIntent): LadderEntryFailureReason | null =>
  paymentIntent.status === "canceled" && paymentIntent.cancellation_reason === "duplicate"
    ? LADDER_ENTRY_FAILURE_REASON.CARD_ALREADY_USED
    : null;

/** Records what Stripe says happened to an entry payment, settling a held one first. */
export const recordLadderEntryPaymentIntent = async ({
  db,
  stripe,
  paymentIntent: reported,
  now,
}: {
  db: Db;
  stripe: Stripe;
  paymentIntent: Stripe.PaymentIntent;
  now: Date;
}): Promise<LadderEntryPayment | null> => {
  const { kind, ladderId, payerId } = reported.metadata ?? {};
  if (kind !== LADDER_ENTRY_PAYMENT_KIND || !ladderId || !payerId) return null;
  const paymentIntent =
    reported.status === "requires_capture"
      ? await settleHeldEntryPayment({ db, stripe, paymentIntent: reported, now })
      : reported;
  const paymentRef = entryPaymentRef(db, ladderId, payerId);
  let newlyPaid = false;
  const recorded = await db.runTransaction(async (transaction) => {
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
    newlyPaid = status === LADDER_ENTRY_PAYMENT_STATUS.PAID;
    return { ...payment, ...update };
  });
  if (newlyPaid && recorded?.teamKey) {
    const team = teamEntryStatus(recorded, await readPayments(db, ladderId, recorded.playerIds));
    if (team.status === LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER) {
      await notifyPartnersToPay({ db, payment: recorded, unpaidPlayerIds: team.unpaidPlayerIds });
    }
  }
  return recorded;
};

/** Refunds one player's entry payment once; the amount depends on why (see getLadderEntryRefundAmount). */
export const refundLadderEntryPayment = async ({
  db,
  stripe,
  ladderId,
  payerId,
  reason,
  now,
}: {
  db: Db;
  stripe: Stripe;
  ladderId: string;
  payerId: string;
  reason: LadderEntryRefundReason;
  now: Date;
}): Promise<number> => {
  const paymentRef = entryPaymentRef(db, ladderId, payerId);
  const payment = (await paymentRef.get()).data() as LadderEntryPayment | undefined;
  if (payment?.status !== LADDER_ENTRY_PAYMENT_STATUS.PAID) return 0;
  const amount = getLadderEntryRefundAmount(payment, reason);
  await stripe.refunds.create(
    {
      payment_intent: payment.paymentIntentId,
      amount: toMinorUnits(amount),
      metadata: { kind: LADDER_ENTRY_PAYMENT_KIND, ladderId, entrantKey: payment.entrantKey, payerId, reason },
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
 * Refunds every paid share of a place nobody holds any more: in full if it was
 * never taken, the entry fee only if it was left while leaving was open. In
 * doubles both partners get their own share back. Returns each payer's refund.
 */
const refundEntrantWithoutPlace = async ({
  db,
  stripe,
  ladder,
  ladderId,
  entrantKey,
  now,
}: {
  db: Db;
  stripe: Stripe;
  ladder: Ladder;
  ladderId: string;
  entrantKey: string;
  now: Date;
}): Promise<Record<string, number>> => {
  const doubles = ladder.ladderType === LADDER_TYPE.DOUBLES;
  if ((await entrantRef(db, ladderId, entrantKey, doubles).get()).exists) {
    throw new HttpsError("failed-precondition", "still_joined");
  }
  const paid = (await readEntrantPayments(db, ladderId, entrantKey)).filter(
    (payment) => payment.status === LADDER_ENTRY_PAYMENT_STATUS.PAID,
  );
  if (!paid.length) return {};
  const joined = paid.some((payment) => payment.joinedAt);
  if (joined && normalizeLadderStatus(ladder.status) !== LADDER_STATUS.REGISTRATION_OPEN) {
    throw new HttpsError("failed-precondition", "registration_closed");
  }
  const reason = joined ? LADDER_ENTRY_REFUND_REASON.LEFT_BEFORE_FIRST_MATCH : LADDER_ENTRY_REFUND_REASON.NOT_JOINED;
  const refunds: Record<string, number> = {};
  for (const payment of paid) {
    refunds[payment.payerId] = await refundLadderEntryPayment({
      db,
      stripe,
      ladderId,
      payerId: payment.payerId,
      reason,
      now,
    });
  }
  return refunds;
};

/** The app's refund after leaving, or after a join that never happened. */
export const refundLadderEntryWithoutPlace = async ({
  db,
  stripe,
  userId,
  ladderId,
  now,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  ladderId: string;
  now: Date;
}): Promise<{ refunded: number }> => {
  const [ladderSnap, paymentSnap] = await Promise.all([
    ladderRef(db, ladderId).get(),
    entryPaymentRef(db, ladderId, userId).get(),
  ]);
  const ladder = ladderSnap.data() as Ladder | undefined;
  const own = paymentSnap.data() as LadderEntryPayment | undefined;
  if (!ladder || !own) throw new HttpsError("not-found", "No entry payment found");
  const refunds = await refundEntrantWithoutPlace({ db, stripe, ladder, ladderId, entrantKey: own.entrantKey, now });
  return { refunded: refunds[userId] ?? 0 };
};

/**
 * When a paid entrant leaves (their participant or team doc is deleted) while
 * registration is open, refunds every share without waiting for the app's
 * call, which may never arrive. Leaving is only open during registration, so
 * a delete at any other time is not a leave and refunds nothing.
 */
export const refundLeftLadderEntry = async ({
  db,
  stripe,
  ladderId,
  entrantKey,
  now,
}: {
  db: Db;
  stripe: Stripe;
  ladderId: string;
  entrantKey: string;
  now: Date;
}): Promise<number> => {
  const ladder = (await ladderRef(db, ladderId).get()).data() as Ladder | undefined;
  if (!ladder || !isCashLadder(ladder)) return 0;
  if (normalizeLadderStatus(ladder.status) !== LADDER_STATUS.REGISTRATION_OPEN) return 0;
  try {
    const refunds = await refundEntrantWithoutPlace({ db, stripe, ladder, ladderId, entrantKey, now });
    return Object.keys(refunds).length;
  } catch (error) {
    if (error instanceof HttpsError && error.code === "failed-precondition") return 0;
    throw error;
  }
};

/** A doubles team that one partner has paid for and the other hasn't yet. */
const readAwaitingTeamEntry = async ({
  db,
  ladderId,
  userId,
  teamKey,
}: {
  db: Db;
  ladderId: string;
  userId: string;
  teamKey: string;
}) => {
  const ladder = (await ladderRef(db, ladderId).get()).data() as Ladder | undefined;
  if (!ladder) throw new HttpsError("not-found", "Ladder not found");
  const payments = (await readEntrantPayments(db, ladderId, teamKey)).filter((payment) =>
    payment.playerIds.includes(userId),
  );
  const [anyPayment] = payments;
  if (!anyPayment) throw new HttpsError("not-found", "No team entry found");
  if ((await entrantRef(db, ladderId, teamKey, true).get()).exists) {
    throw new HttpsError("failed-precondition", "already_joined");
  }
  const team = teamEntryStatus(anyPayment, payments);
  if (team.status !== LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER) {
    throw new HttpsError("failed-precondition", `team_${team.status}`);
  }
  return { ladder, payments, team };
};

/**
 * Before the partner has paid, either player may back out of a doubles entry:
 * the player who paid cancels their share, or the partner declines. Either way
 * every paid share is refunded in full and the other player is told.
 */
export const withdrawLadderTeamEntry = async ({
  db,
  stripe,
  userId,
  ladderId,
  teamKey,
  now,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  ladderId: string;
  teamKey: string;
  now: Date;
}): Promise<{ refunded: number }> => {
  const { ladder, payments, team } = await readAwaitingTeamEntry({ db, ladderId, userId, teamKey });
  const cancelling = team.paidPlayerIds.includes(userId);
  const reason = cancelling
    ? LADDER_ENTRY_REFUND_REASON.ENTRY_CANCELLED
    : LADDER_ENTRY_REFUND_REASON.PARTNER_DID_NOT_PAY;
  let refunded = 0;
  for (const payerId of team.paidPlayerIds) {
    refunded += await refundLadderEntryPayment({ db, stripe, ladderId, payerId, reason, now });
  }
  const name = await playerName(db, userId);
  const ladderName = ladder.name ?? "the ladder";
  const others = payments[0].playerIds.filter((playerId) => playerId !== userId);
  const withdrawn = {
    userIds: others,
    ladder: { ladderId },
    kind: `team-entry-withdrawn-${teamKey}-${now.getTime()}`,
    tab: "Summary",
    data: { action: LADDER_TEAM_ENTRY_NOTIFICATION_ACTION, teamKey, teamId: payments[0].teamId ?? null },
  };
  await (cancelling
    ? notifyLadderPlayers({
        ...withdrawn,
        key: "ladderEntry.cancelled",
        vars: { partner: name, ladder: ladderName },
      })
    : notifyLadderPlayers({
        ...withdrawn,
        key: "ladderEntry.partnerDeclined",
        vars: {
          partner: name,
          ladder: ladderName,
          amount: formatCurrency(refunded, payments[0].currencyType),
        },
      }));
  return { refunded: cancelling ? refunded : 0 };
};

/** Reminds a doubles partner to pay their share, at most once per PARTNER_REMINDER_MINUTES. */
export const remindLadderTeamPartner = async ({
  db,
  userId,
  ladderId,
  teamKey,
  now,
}: {
  db: Db;
  userId: string;
  ladderId: string;
  teamKey: string;
  now: Date;
}): Promise<{ reminded: boolean; remindAvailableAt: number | null }> => {
  const { payments, team } = await readAwaitingTeamEntry({ db, ladderId, userId, teamKey });
  const own = payments.find((payment) => payment.payerId === userId);
  if (!own || !team.paidPlayerIds.includes(userId)) {
    throw new HttpsError("failed-precondition", "not_paid");
  }
  const waitUntil = nextPartnerReminderAt(own.partnerRemindedAt, now);
  if (waitUntil !== null) return { reminded: false, remindAvailableAt: waitUntil };
  await entryPaymentRef(db, ladderId, userId).update({ partnerRemindedAt: now, updatedAt: now });
  await notifyPartnersToPay({ db, payment: own, unpaidPlayerIds: team.unpaidPlayerIds, remindedAt: now });
  return { reminded: true, remindAvailableAt: now.getTime() + PARTNER_REMINDER_MINUTES * 60 * 1000 };
};

/** When the payer may remind their partner again (ms), or null if they may now. */
export const nextPartnerReminderAt = (remindedAt: unknown, now: Date): number | null => {
  const lastMs = toDateMs(remindedAt);
  if (lastMs === null) return null;
  const nextMs = lastMs + PARTNER_REMINDER_MINUTES * 60 * 1000;
  return nextMs > now.getTime() ? nextMs : null;
};

export const toDateMs = (value: unknown): number | null => {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return null;
};

export interface LadderTeamEntryView {
  teamKey: string;
  teamId: string | null;
  playerIds: string[];
  status: LadderTeamEntryStatus;
  paidPlayerIds: string[];
  /** What each player pays for their share. */
  shares: Record<string, number>;
  currencyType: string;
  joined: boolean;
  /** When the caller may next remind their partner to pay (ms), or null if they may now. */
  remindAvailableAt: number | null;
}

/**
 * The caller's doubles team entry on a ladder that at least one partner has
 * paid towards, or null. Feeds the team entry screen and the ladder banner.
 */
export const readLadderTeamEntry = async ({
  db,
  userId,
  ladderId,
  now = new Date(),
}: {
  db: Db;
  userId: string;
  ladderId: string;
  now?: Date;
}): Promise<LadderTeamEntryView | null> => {
  const ladder = (await ladderRef(db, ladderId).get()).data() as Ladder | undefined;
  if (!ladder || ladder.ladderType !== LADDER_TYPE.DOUBLES) return null;
  const paid = await ladderRef(db, ladderId)
    .collection(LADDER_ENTRY_PAYMENTS_COLLECTION)
    .where("playerIds", "array-contains", userId)
    .where("status", "==", LADDER_ENTRY_PAYMENT_STATUS.PAID)
    .get();
  const [first] = paid.docs.map((doc) => doc.data() as LadderEntryPayment);
  if (!first?.teamKey) return null;
  const payments = await readEntrantPayments(db, ladderId, first.entrantKey);
  const team = teamEntryStatus(first, payments);
  return {
    teamKey: first.teamKey,
    teamId: first.teamId ?? null,
    playerIds: first.playerIds,
    status: team.status,
    paidPlayerIds: team.paidPlayerIds,
    shares: Object.fromEntries(
      first.playerIds.map((playerId) => [
        playerId,
        getLadderEntryShare({ entryFee: ladder.entryFee, playerIds: first.playerIds, userId: playerId }).total,
      ]),
    ),
    currencyType: first.currencyType,
    joined: (await entrantRef(db, ladderId, first.entrantKey, true).get()).exists,
    remindAvailableAt: nextPartnerReminderAt(
      payments.find((payment) => payment.payerId === userId)?.partnerRemindedAt,
      now,
    ),
  };
};

/** A doubles place the caller's partner has paid towards and the caller still owes a share of. */
export interface PendingLadderTeamShare {
  ladderId: string;
  ladderName: string;
  teamKey: string;
  teamId: string | null;
  partnerId: string;
  partnerName: string;
}

/**
 * Every open doubles ladder where the caller's partner has paid their share
 * and the caller hasn't. Feeds the Competitions screen.
 */
export const readPendingLadderTeamShares = async ({
  db,
  userId,
  now = new Date(),
}: {
  db: Db;
  userId: string;
  now?: Date;
}): Promise<PendingLadderTeamShare[]> => {
  const snap = await db
    .collectionGroup(LADDER_ENTRY_PAYMENTS_COLLECTION)
    .where("playerIds", "array-contains", userId)
    .get();
  const payments = snap.docs.map((doc) => doc.data() as LadderEntryPayment);
  const owed = payments.filter(
    (payment) =>
      payment.teamKey &&
      payment.payerId !== userId &&
      teamEntryStatus(
        payment,
        payments.filter((other) => other.ladderId === payment.ladderId && other.entrantKey === payment.entrantKey),
      ).status === LADDER_TEAM_ENTRY_STATUS.AWAITING_PARTNER,
  );
  const shares = await Promise.all(
    owed.map(async (payment): Promise<PendingLadderTeamShare | null> => {
      const ladder = (await ladderRef(db, payment.ladderId).get()).data() as Ladder | undefined;
      if (!ladder || getLadderRegistrationBlock(ladder, now.getTime())) return null;
      if ((await entrantRef(db, payment.ladderId, payment.entrantKey, true).get()).exists) return null;
      return {
        ladderId: payment.ladderId,
        ladderName: ladder.name,
        teamKey: payment.teamKey as string,
        teamId: payment.teamId ?? null,
        partnerId: payment.payerId,
        partnerName: await playerName(db, payment.payerId),
      };
    }),
  );
  return shares.filter((share): share is PendingLadderTeamShare => share !== null);
};

/** One of the caller's ladder entry payments, for the Payment History screen. */
export interface LadderPaymentHistoryItem {
  id: string;
  ladderId: string;
  ladderName: string;
  doubles: boolean;
  status: LadderEntryPayment["status"];
  entryFee: number;
  platformFee: number;
  total: number;
  currencyType: string;
  refundedAmount: number | null;
  refundReason: LadderEntryRefundReason | null;
  /** When it was paid, or last changed if it never was (ms). */
  at: number;
  refundedAt: number | null;
}

/**
 * Every ladder entry payment the caller made: paid, refunded and failed,
 * newest first. A payment sheet that was opened and abandoned took nothing,
 * so pending ones are left out.
 */
export const readLadderPaymentHistory = async ({
  db,
  userId,
}: {
  db: Db;
  userId: string;
}): Promise<LadderPaymentHistoryItem[]> => {
  const snap = await db
    .collectionGroup(LADDER_ENTRY_PAYMENTS_COLLECTION)
    .where("playerIds", "array-contains", userId)
    .get();
  const payments = snap.docs
    .map((doc) => doc.data() as LadderEntryPayment)
    .filter((payment) => payment.payerId === userId && payment.status !== LADDER_ENTRY_PAYMENT_STATUS.PENDING);
  const ladderIds = [...new Set(payments.map((payment) => payment.ladderId))];
  const ladders = new Map(
    ladderIds.length
      ? (await db.getAll(...ladderIds.map((ladderId) => ladderRef(db, ladderId)))).map((snap) => [
          snap.id,
          snap.data() as Ladder | undefined,
        ])
      : [],
  );
  return payments
    .map((payment) => ({
      id: `${payment.ladderId}-${payment.payerId}`,
      ladderId: payment.ladderId,
      ladderName: ladders.get(payment.ladderId)?.name ?? "Ladder",
      doubles: !!payment.teamKey,
      status: payment.status,
      entryFee: payment.entryFee,
      platformFee: payment.platformFee,
      total: payment.total,
      currencyType: payment.currencyType,
      refundedAmount: payment.refundedAmount ?? null,
      refundReason: payment.refundReason ?? null,
      at: toDateMs(payment.paidAt) ?? toDateMs(payment.updatedAt) ?? 0,
      refundedAt: toDateMs(payment.refundedAt),
    }))
    .sort((a, b) => b.at - a.at);
};
