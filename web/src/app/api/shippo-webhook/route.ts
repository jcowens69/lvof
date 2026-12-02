import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Order, ordersStore } from "@/lib/orders";
import { findOrderForTransaction, getTransaction, markNoLongerWaiting, shippoConfigured } from "@/lib/shippo";

export const runtime = "nodejs";

/**
 * Shippo calls this when a label is bought (transaction_created / transaction_updated).
 * Add it in Shippo as https://<site>/api/shippo-webhook?token=<SHIPPO_WEBHOOK_TOKEN>.
 * It saves the tracking number on the order and, optionally, tells Zapier so it can send the shipped email.
 */
export async function POST(req: Request) {
  const expected = process.env.SHIPPO_WEBHOOK_TOKEN;
  if (!shippoConfigured() || !expected) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const given = new URL(req.url).searchParams.get("token") ?? "";
  if (!sameSecret(given, expected)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let body: { event?: string; data?: { object_id?: string } };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: true });
  }
  if (body.event !== "transaction_created" && body.event !== "transaction_updated") return NextResponse.json({ ok: true });
  const txId = body.data?.object_id;
  if (!txId || !/^[A-Za-z0-9]{8,64}$/.test(txId)) return NextResponse.json({ ok: true });

  // Don't trust the payload: read the label back from Shippo with our own key.
  const t = await getTransaction(txId);
  if (t.status !== "SUCCESS" || !t.tracking_number) return NextResponse.json({ ok: true });

  const orderId = await findOrderForTransaction(t);
  if (!orderId) return NextResponse.json({ ok: true, matched: false });
  const store = ordersStore();
  const order = (await store.get(orderId, { type: "json" })) as Order | null;
  if (!order) return NextResponse.json({ ok: true, matched: false });
  if (order.tracking?.transactionId === t.object_id) return NextResponse.json({ ok: true }); // already saved

  const carrier = typeof t.rate === "object" ? t.rate?.provider : undefined;
  const shipped: Order = {
    ...order,
    tracking: { number: t.tracking_number, url: t.tracking_url_provider, carrier, labelUrl: t.label_url, transactionId: t.object_id },
    shippedAt: new Date().toISOString(),
  };
  await store.setJSON(orderId, shipped);
  await markNoLongerWaiting(orderId);

  // Optional: same Zapier hook as paid orders, with event "shipped", for the shipped email.
  const hook = process.env.ORDER_WEBHOOK_URL;
  if (hook) {
    try {
      await fetch(hook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event: "shipped",
          order_number: shipped.number,
          order_id: shipped.id,
          customer_name: shipped.customer?.name ?? "",
          customer_email: shipped.customer?.email ?? "",
          carrier: carrier ?? "",
          tracking_number: t.tracking_number,
          tracking_url: t.tracking_url_provider ?? "",
          shipped_at: shipped.shippedAt,
        }),
      });
    } catch {
      // Tracking is saved on the order either way.
    }
  }
  return NextResponse.json({ ok: true, matched: true });
}

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
