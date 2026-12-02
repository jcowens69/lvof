import type { Metadata } from "next";
import SuccessClient from "./SuccessClient";

export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const number = order && /^LV-[0-9A-F]{8}$/.test(order) ? order : undefined;
  return <SuccessClient number={number} />;
}
