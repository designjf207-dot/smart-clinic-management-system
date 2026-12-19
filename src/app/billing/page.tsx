import { getBilling } from "@/lib/queries";
import BillingClient from "./billing-client";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const data = await getBilling();
  return <BillingClient data={data} />;
}