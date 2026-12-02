import { NextResponse } from "next/server";
import Stripe from "stripe";
import { Order, ordersStore } from "@/lib/orders";
import { createShippoOrder, shippoConfigured } from "@/lib/shippo";

export const runtime = "nodejs";

/**
 * Stripe calls this when a checkout finishes. It marks the order paid, saves the
 * customer and ship-to details, and (optionally) posts the order to a Zapier hook.
 */
export async function POST(req: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const stripe = new Stripe(key);

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded" || event.type === "checkout.session.expired") {
    const s = event.data.object as Stripe.Checkout.Session;
    const id = s.client_reference_id ?? s.metadata?.order_id;
    if (!id) return NextResponse.json({ ok: true });
    const store = ordersStore();
    const order = (await store.get(id, { type: "json" })) as Order | null;
    if (!order) return NextResponse.json({ ok: true });

    if (event.type === "checkout.session.expired") {
      if (order.status === "pending") await store.setJSON(id, { ...order, status: "abandoned" });
      return NextResponse.json({ ok: true });
    }
    if (s.payment_status !== "paid") return NextResponse.json({ ok: true }); // wait for async_payment_succeeded
    if (order.status === "paid") return NextResponse.json({ ok: true }); // already handled

    const ship = s.collected_information?.shipping_details;
    const paid: Order = {
      ...order,
      status: "paid",
      paidAt: new Date().toISOString(),
      amountTotalCents: s.amount_total ?? undefined,
      shippingCents: s.total_details?.amount_shipping ?? undefined,
      taxCents: s.total_details?.amount_tax ?? undefined,
      customer: { name: s.customer_details?.name, email: s.customer_details?.email, phone: s.customer_details?.phone },
      shipTo: ship ? { name: ship.name, address: { ...ship.address } } : undefined,
    };
    await store.setJSON(id, paid);

    // Send it to Shippo as an order to ship. No label is bought here; that happens in Shippo by hand.
    if (shippoConfigured()) {
      try {
        const shippoOrderId = await createShippoOrder(paid);
        if (shippoOrderId) await store.setJSON(id, { ...paid, shippoOrderId });
      } catch (e) {
        await store.setJSON(id, { ...paid, shippoError: String(e).slice(0, 500) });
      }
    }

    // Optional: hand the paid order to Zapier (Webhooks by Zapier "Catch Hook") for the order log and emails.
    const hook = process.env.ORDER_WEBHOOK_URL;
    if (hook) {
      try {
        await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(flatten(paid)) });
      } catch {
        // The order is saved either way; Zapier can catch up from Stripe.
      }
    }
  }

  return NextResponse.json({ ok: true });
}

/** Flat fields are easier to map into a Google Sheet row in Zapier. */
function flatten(o: Order) {
  const a = o.shipTo?.address ?? {};
  return {
    event: "paid",
    order_number: o.number,
    order_id: o.id,
    paid_at: o.paidAt,
    total: ((o.amountTotalCents ?? 0) / 100).toFixed(2),
    shipping: ((o.shippingCents ?? 0) / 100).toFixed(2),
    tax: ((o.taxCents ?? 0) / 100).toFixed(2),
    customer_name: o.customer?.name ?? "",
    customer_email: o.customer?.email ?? "",
    customer_phone: o.customer?.phone ?? "",
    ship_name: o.shipTo?.name ?? "",
    ship_line1: a.line1 ?? "",
    ship_line2: a.line2 ?? "",
    ship_city: a.city ?? "",
    ship_state: a.state ?? "",
    ship_zip: a.postal_code ?? "",
    items: o.lines
      .map((l) => [`${l.qty}x ${l.name}${l.variant ? ` (${l.variant})` : ""}`, ...Object.entries(l.details).map(([k, v]) => `${k}: ${v}`), l.photoUrl && `Photo: ${l.photoUrl}`, l.fulfilledBy && `Made by: ${l.fulfilledBy}`].filter(Boolean).join(" | "))
      .join("\n"),
    lines: o.lines,
  };
}
