import * as admin from "firebase-admin";
import type Stripe from "stripe";
import { PAYMENT_ACCOUNTS_COLLECTION } from "courtchamps-shared/types";
import type { PaymentAccount } from "courtchamps-shared/types";

type Db = admin.firestore.Firestore;

export const paymentAccountRef = (db: Db, userId: string) =>
  db.collection(PAYMENT_ACCOUNTS_COLLECTION).doc(userId);

export const readPaymentAccount = async (db: Db, userId: string): Promise<PaymentAccount | null> => {
  const snap = await paymentAccountRef(db, userId).get();
  return snap.exists ? (snap.data() as PaymentAccount) : null;
};

/** The player's Stripe customer, created once and reused for every entry fee. */
export const ensureStripeCustomer = async ({
  db,
  stripe,
  userId,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
}): Promise<string> => {
  const existing = await readPaymentAccount(db, userId);
  if (existing?.stripeCustomerId) return existing.stripeCustomerId;
  const customer = await stripe.customers.create(
    { metadata: { userId } },
    { idempotencyKey: `customer-${userId}` },
  );
  await paymentAccountRef(db, userId).set(
    { userId, stripeCustomerId: customer.id, updatedAt: new Date() },
    { merge: true },
  );
  return customer.id;
};

/** The player's connected account for receiving prizes, created once. */
export const ensureStripeConnectedAccount = async ({
  db,
  stripe,
  userId,
  country,
}: {
  db: Db;
  stripe: Stripe;
  userId: string;
  country: string;
}): Promise<string> => {
  const existing = await readPaymentAccount(db, userId);
  if (existing?.stripeAccountId) return existing.stripeAccountId;
  const account = await stripe.accounts.create(
    {
      type: "express",
      country,
      capabilities: { transfers: { requested: true } },
      business_type: "individual",
      metadata: { userId },
    },
    { idempotencyKey: `connect-${userId}` },
  );
  await paymentAccountRef(db, userId).set(
    {
      userId,
      stripeAccountId: account.id,
      payoutsEnabled: account.payouts_enabled ?? false,
      detailsSubmitted: account.details_submitted ?? false,
      updatedAt: new Date(),
    },
    { merge: true },
  );
  return account.id;
};

/** Mirrors a connected account's state; returns the player whose account it is. */
export const recordConnectedAccount = async ({
  db,
  account,
}: {
  db: Db;
  account: Stripe.Account;
}): Promise<{ userId: string; payoutsEnabled: boolean } | null> => {
  const userId = account.metadata?.userId;
  if (!userId) return null;
  const payoutsEnabled = Boolean(account.payouts_enabled);
  await paymentAccountRef(db, userId).set(
    {
      userId,
      stripeAccountId: account.id,
      payoutsEnabled,
      detailsSubmitted: Boolean(account.details_submitted),
      updatedAt: new Date(),
    },
    { merge: true },
  );
  return { userId, payoutsEnabled };
};
