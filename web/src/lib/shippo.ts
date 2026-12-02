import { getStore } from "@netlify/blobs";
import { Order } from "@/lib/orders";
import { DROP_SHIPPED_BY, weightFor } from "@/lib/shipping";

const BASE = "https://api.goshippo.com";

export const shippoConfigured = () => Boolean(process.env.SHIPPO_API_KEY);

async function shippo<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `ShippoToken ${process.env.SHIPPO_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shippo ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

/** Shippo order id -> our order id, plus a list of orders still waiting on a label (for matching). */
const indexStore = () => getStore({ name: "lvof-shippo-index", consistency: "strong" });
type Waiting = { orderId: string; name: string; zip: string; at: string }[];

export type ShippoTransaction = {
  object_id: string;
  status: string;
  tracking_number?: string;
  tracking_url_provider?: string;
  label_url?: string;
  metadata?: string;
  order?: string | null;
  rate?: { shipment?: string; provider?: string; servicelevel_name?: string; servicelevel?: { name?: string } } | string;
};

/**
 * Sends a paid order to Shippo as an order (no label is bought here).
 * It shows up in Shippo's Orders page, where a label is bought by hand.
 * Returns the Shippo order id, or undefined when nothing ships from Jeff.
 */
export async function createShippoOrder(order: Order): Promise<string | undefined> {
  const lines = order.lines.filter((l) => !DROP_SHIPPED_BY.has(l.fulfilledBy ?? ""));
  if (lines.length === 0) return undefined;
  const a = order.shipTo?.address ?? {};
  const totalOz = lines.reduce((n, l) => n + weightFor(l.slug, l.variant) * l.qty, 0);
  const subtotal = lines.reduce((n, l) => n + l.unitCents * l.qty, 0);

  const created = await shippo<{ object_id: string }>("/orders/", {
    method: "POST",
    body: {
      order_number: order.number,
      order_status: "PAID",
      placed_at: order.paidAt ?? new Date().toISOString(),
      to_address: {
        name: order.shipTo?.name ?? order.customer?.name ?? "",
        street1: a.line1 ?? "",
        street2: a.line2 ?? "",
        city: a.city ?? "",
        state: a.state ?? "",
        zip: a.postal_code ?? "",
        country: a.country ?? "US",
        phone: order.customer?.phone ?? "",
        email: order.customer?.email ?? "",
      },
      line_items: lines.map((l) => ({
        title: l.name,
        variant_title: l.variant ?? "",
        sku: l.variant ? `${l.slug}:${l.variant}` : l.slug,
        quantity: l.qty,
        total_price: ((l.unitCents * l.qty) / 100).toFixed(2),
        currency: "USD",
        weight: (weightFor(l.slug, l.variant) * l.qty).toFixed(2),
        weight_unit: "oz",
      })),
      weight: totalOz.toFixed(2),
      weight_unit: "oz",
      subtotal_price: (subtotal / 100).toFixed(2),
      shipping_cost: ((order.shippingCents ?? 0) / 100).toFixed(2),
      shipping_cost_currency: "USD",
      currency: "USD",
      notes: `LVOF ${order.number}`,
    },
  });

  const idx = indexStore();
  await idx.setJSON(`shippo-order/${created.object_id}`, { orderId: order.id });
  await idx.setJSON(`number/${order.number}`, { orderId: order.id });
  const waiting = ((await idx.get("waiting", { type: "json" })) as Waiting | null) ?? [];
  waiting.push({ orderId: order.id, name: norm(order.shipTo?.name), zip: (a.postal_code ?? "").slice(0, 5), at: new Date().toISOString() });
  await idx.setJSON("waiting", waiting.slice(-500));
  return created.object_id;
}

export const getTransaction = (id: string) => shippo<ShippoTransaction>(`/transactions/${encodeURIComponent(id)}`);

/** Works out which of our orders a Shippo label belongs to. */
export async function findOrderForTransaction(t: ShippoTransaction): Promise<string | undefined> {
  const idx = indexStore();
  // 1. Label bought from the Shippo order we created.
  if (t.order) {
    const hit = (await idx.get(`shippo-order/${t.order}`, { type: "json" })) as { orderId: string } | null;
    if (hit) return hit.orderId;
  }
  // 2. Label metadata like "LV-3F9A2C1B" (if typed in when buying).
  const m = t.metadata?.toUpperCase().match(/LV-[0-9A-F]{8}/);
  if (m) {
    const hit = (await idx.get(`number/${m[0]}`, { type: "json" })) as { orderId: string } | null;
    if (hit) return hit.orderId;
  }
  // 3. Fall back to the shipment's recipient name + ZIP among orders still waiting on a label.
  let shipmentId = typeof t.rate === "object" ? t.rate?.shipment : undefined;
  if (!shipmentId && typeof t.rate === "string") shipmentId = (await shippo<{ shipment?: string }>(`/rates/${encodeURIComponent(t.rate)}`)).shipment;
  if (!shipmentId) return undefined;
  const s = await shippo<{ order?: string | null; address_to?: { name?: string; zip?: string } }>(`/shipments/${encodeURIComponent(shipmentId)}`);
  if (s.order) {
    const hit = (await idx.get(`shippo-order/${s.order}`, { type: "json" })) as { orderId: string } | null;
    if (hit) return hit.orderId;
  }
  const name = norm(s.address_to?.name), zip = (s.address_to?.zip ?? "").slice(0, 5);
  if (!name || !zip) return undefined;
  const waiting = ((await idx.get("waiting", { type: "json" })) as Waiting | null) ?? [];
  const matches = waiting.filter((w) => w.zip === zip && w.name === name);
  return matches.length === 1 ? matches[0].orderId : undefined;
}

export async function markNoLongerWaiting(orderId: string) {
  const idx = indexStore();
  const waiting = ((await idx.get("waiting", { type: "json" })) as Waiting | null) ?? [];
  await idx.setJSON("waiting", waiting.filter((w) => w.orderId !== orderId));
}

const norm = (s?: string | null) => (s ?? "").toLowerCase().replace(/[^a-z]/g, "");
