/**
 * Flat shipping choices shown on Stripe Checkout.
 * PLACEHOLDER PRICES: set these to what LVOF wants to charge before going live.
 * Amounts are in cents.
 */
export type ShippingChoice = { label: string; cents: number; minDays: number; maxDays: number };

export const shippingChoices: ShippingChoice[] = [
  { label: "Standard shipping", cents: 995, minDays: 5, maxDays: 10 },
];
