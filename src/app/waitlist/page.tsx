import { getWaitlist } from "@/lib/queries";
import WaitlistClient from "./waitlist-client";

export const dynamic = "force-dynamic";

export default async function WaitlistPage() {
  const data = await getWaitlist();
  return <WaitlistClient data={data} />;
}