"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useCart } from "@/lib/cart";

export default function SuccessClient({ number }: { number?: string }) {
  const { clear } = useCart();
  useEffect(() => { clear(); }, [clear]);

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 pt-20 text-center">
      <p className="eyebrow mb-4">Order received</p>
      <h1 className="font-display text-5xl font-light">Thank you</h1>
      {number && <p className="mt-5 text-lg">Your order number is <span className="font-semibold">{number}</span>.</p>}
      <p className="mt-3 text-fg/75">A receipt is on its way to your email. We&apos;ll let you know when your order ships.</p>
      <Link href="/shop" className="btn btn-ghost mt-10">Back to the shop</Link>
    </div>
  );
}
