import { getStore } from "@netlify/blobs";

/** One line of an order, priced on the server from products.ts. */
export type OrderLine = {
  slug: string;
  name: string;
  variant?: string;
  qty: number;
  unitCents: number;
  fulfilledBy?: string;
  details: Record<string, string>; // Name, Dates, Loved one, Banner #, Notes...
  photoUrl?: string;
  crop?: string;
};

export type Order = {
  id: string;
  number: string;
  status: "pending" | "paid" | "abandoned";
  createdAt: string;
  paidAt?: string;
  lines: OrderLine[];
  stripeSessionId?: string;
  amountTotalCents?: number;
  shippingCents?: number;
  taxCents?: number;
  customer?: { name?: string | null; email?: string | null; phone?: string | null };
  shipTo?: { name?: string | null; address?: Record<string, string | null | undefined> | null };
  /** Shippo: the order created there (labels are bought by hand in Shippo). */
  shippoOrderId?: string;
  shippoError?: string;
  /** Filled in when a label is bought in Shippo. */
  tracking?: { number: string; url?: string; carrier?: string; labelUrl?: string; transactionId: string };
  shippedAt?: string;
};

export const ordersStore = () => getStore({ name: "lvof-orders", consistency: "strong" });
export const photosStore = () => getStore({ name: "lvof-order-photos" });

/** Short order number customers and vendors can read, e.g. LV-3F9A2C1B. */
export const orderNumber = (id: string) => `LV-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/** One-line summary of an order's items, for Stripe metadata (max 500 chars). */
export function summarize(lines: OrderLine[]): string {
  const s = lines
    .map((l) => {
      const who = l.details["Name"] || l.details["Loved one"];
      return `${l.qty}x ${l.name}${l.variant ? ` (${l.variant})` : ""}${who ? ` for ${who}` : ""}`;
    })
    .join("; ");
  return s.length > 500 ? s.slice(0, 497) + "..." : s;
}
