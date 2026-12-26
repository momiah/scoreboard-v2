export const getStripePublishableKey = (): string => process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

export const STRIPE_URL_SCHEME = "courtchamps";

export const STRIPE_RETURN_URL = `${STRIPE_URL_SCHEME}://stripe-redirect`;

export const STRIPE_MERCHANT_NAME = "Court Champs";

export const isStripeConfigured = (): boolean => /^pk_(test|live)_/.test(getStripePublishableKey());
