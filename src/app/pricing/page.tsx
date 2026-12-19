import { getPricing } from "@/lib/queries";
import PricingClient from "./pricing-client";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const data = await getPricing();
  return <PricingClient data={data} />;
}