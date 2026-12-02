import { NextResponse } from "next/server";
import Stripe from "stripe";
import { randomUUID } from "crypto";
import { getProduct } from "@/lib/products";
import { shippingChoices } from "@/lib/shipping";
import { Order, OrderLine, ordersStore, photosStore, orderNumber, summarize } from "@/lib/orders";

export const runtime = "nodejs";

type IncomingItem = {
  slug: string;
  variant?: string;
  qty: number;
  personalization?: Record<string, string>;
};

const MAX_LINES = 25;
const MAX_QTY = 100;
const MAX_PHOTO_CHARS = 5_000_000; // ~3.7 MB JPEG as a data URL

export async function POST(req: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "Checkout isn't switched on yet." }, { status: 503 });
  const stripe = new Stripe(key);

  let items: IncomingItem[];
  try {
    const body = await req.json();
    items = Array.isArray(body?.items) ? body.items : [];
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  if (items.length === 0) return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  if (items.length > MAX_LINES) return NextResponse.json({ error: "Too many items in one order." }, { status: 400 });

  const origin = process.env.SITE_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  const id = randomUUID();
  const number = orderNumber(id);
  const lines: OrderLine[] = [];
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

  for (const [n, it] of items.entries()) {
    // Never trust prices from the browser: look them up again here.
    const product = getProduct(String(it.slug));
    if (!product) return NextResponse.json({ error: "An item in your cart is no longer sold." }, { status: 400 });
    const variant = product.variants?.find((v) => v.label === it.variant);
    if (product.variants && !variant) return NextResponse.json({ error: `Please choose an option for ${product.name}.` }, { status: 400 });
    const qty = Math.floor(Number(it.qty));
    if (!(qty >= 1 && qty <= MAX_QTY)) return NextResponse.json({ error: "Please check your quantities." }, { status: 400 });
    const unitCents = Math.round((variant?.price ?? product.price) * 100);

    const p = it.personalization ?? {};
    const details: Record<string, string> = {};
    for (const [k, v] of Object.entries(p)) {
      if (k === "photo" || k === "crop") continue;
      details[String(k).slice(0, 40)] = String(v).slice(0, 300);
    }

    let photoUrl: string | undefined;
    if (typeof p.photo === "string" && p.photo.startsWith("data:image/")) {
      if (p.photo.length > MAX_PHOTO_CHARS) return NextResponse.json({ error: "That photo is too large. Please try a smaller one." }, { status: 400 });
      const b64 = p.photo.slice(p.photo.indexOf(",") + 1);
      const bytes = Buffer.from(b64, "base64");
      await photosStore().set(`${id}/${n}`, new Blob([bytes], { type: "image/jpeg" }), { metadata: { order: number } });
      photoUrl = `${origin}/api/order-photo/${id}/${n}`;
    }

    lines.push({ slug: product.slug, name: product.name, variant: variant?.label, qty, unitCents, fulfilledBy: product.fulfilledBy, details, photoUrl, crop: p.crop });

    const desc = [variant?.label, ...Object.entries(details).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join(" | ");
    lineItems.push({
      quantity: qty,
      price_data: {
        currency: "usd",
        unit_amount: unitCents,
        product_data: {
          name: product.name,
          ...(desc && { description: desc.slice(0, 500) }),
          ...(product.image && { images: [`${origin}${product.image}`] }),
          metadata: { slug: product.slug },
        },
      },
    });
  }

  const order: Order = { id, number, status: "pending", createdAt: new Date().toISOString(), lines };
  const metadata = { order_id: id, order_number: number, items: summarize(lines) };

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: lineItems,
    client_reference_id: id,
    metadata,
    payment_intent_data: { metadata, description: `LVOF order ${number}` },
    shipping_address_collection: { allowed_countries: ["US"] },
    shipping_options: shippingChoices.map((s) => ({
      shipping_rate_data: {
        type: "fixed_amount",
        display_name: s.label,
        fixed_amount: { amount: s.cents, currency: "usd" },
        delivery_estimate: { minimum: { unit: "business_day", value: s.minDays }, maximum: { unit: "business_day", value: s.maxDays } },
      },
    })),
    phone_number_collection: { enabled: true },
    automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === "true" },
    custom_text: { submit: { message: "All sales are final. Personalized items are made just for you." } },
    success_url: `${origin}/checkout/success?order=${number}`,
    cancel_url: `${origin}/cart`,
  });

  order.stripeSessionId = session.id;
  await ordersStore().setJSON(id, order);

  return NextResponse.json({ url: session.url });
}
