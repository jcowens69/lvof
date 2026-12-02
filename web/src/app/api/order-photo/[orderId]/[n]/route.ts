import { photosStore } from "@/lib/orders";

export const runtime = "nodejs";

/** Serves a customer's uploaded photo for production. The order id is a random UUID, so links can't be guessed. */
export async function GET(_req: Request, { params }: { params: Promise<{ orderId: string; n: string }> }) {
  const { orderId, n } = await params;
  if (!/^[0-9a-f-]{36}$/.test(orderId) || !/^\d{1,2}$/.test(n)) return new Response("Not found", { status: 404 });
  const blob = await photosStore().get(`${orderId}/${n}`, { type: "arrayBuffer" });
  if (!blob) return new Response("Not found", { status: 404 });
  return new Response(blob, {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" },
  });
}
