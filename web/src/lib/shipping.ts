/**
 * Flat shipping choices shown on Stripe Checkout.
 * PLACEHOLDER PRICES: set these to what LVOF wants to charge before going live.
 * Amounts are in cents.
 */
export type ShippingChoice = { label: string; cents: number; minDays: number; maxDays: number };

export const shippingChoices: ShippingChoice[] = [
  { label: "Standard shipping", cents: 995, minDays: 5, maxDays: 10 },
];

/**
 * Packed weight of ONE unit of each product, in ounces, sent to Shippo with each order line
 * so the order shows a total weight in Shippo. Box sizes are picked in Shippo (package presets).
 * Keys are product slugs from products.ts; for products with options, key by "slug:variantLabel".
 *
 * PLACEHOLDER WEIGHTS: weigh a packed unit of each and replace these numbers.
 */
export const unitWeightOz: Record<string, number> = {
  "custom-memorial-yard-sign": 16,
  "banner-yard-sign": 24, // includes the metal H stake
  "ambassador-cards": 48, // pack of 200 5x7 cards
  "dont-die-for-one-high-yard-sign": 16,
  "thank-you-president-trump-yard-sign": 16,
  "dont-die-for-one-high-bumper-sticker:Bundle of 10": 4,
  "dont-die-for-one-high-bumper-sticker:Bundle of 20": 7,
  "dont-die-for-one-high-bumper-sticker:Bundle of 50": 16,
  "fentanyl-dealers-bumper-sticker:Bundle of 10": 4,
  "fentanyl-dealers-bumper-sticker:Bundle of 20": 7,
  "fentanyl-dealers-bumper-sticker:Bundle of 50": 16,
  "banner-binder": 48,
};

/** Fallback when a product isn't in the table above. */
export const DEFAULT_UNIT_WEIGHT_OZ = 16;

export const weightFor = (slug: string, variant?: string) =>
  unitWeightOz[variant ? `${slug}:${variant}` : slug] ?? unitWeightOz[slug] ?? DEFAULT_UNIT_WEIGHT_OZ;

/** Lines made by these partners ship straight from them, so they're left out of Shippo. */
export const DROP_SHIPPED_BY = new Set(["signs365"]);
