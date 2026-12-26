import Stripe from "stripe";
import { defineSecret } from "firebase-functions/params";
import { HttpsError } from "firebase-functions/v2/https";

export const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
export const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
/** Signs events from players' connected accounts (a separate Connect endpoint in Stripe). */
export const STRIPE_CONNECT_WEBHOOK_SECRET = defineSecret("STRIPE_CONNECT_WEBHOOK_SECRET");

let client: { key: string; stripe: Stripe } | null = null;

/** Null until a real Stripe key is stored in the secret (a placeholder is ignored). */
export const getStripe = (): Stripe | null => {
  const key = STRIPE_SECRET_KEY.value();
  if (!/^(sk|rk)_/.test(key ?? "")) return null;
  if (client?.key !== key) client = { key, stripe: new Stripe(key) };
  return client.stripe;
};

export const requireStripe = (): Stripe => {
  const stripe = getStripe();
  if (!stripe) throw new HttpsError("failed-precondition", "Payments aren't available yet");
  return stripe;
};

export const toStripeCurrency = (currencyType: string | null | undefined): string =>
  (currencyType || "GBP").toLowerCase();
