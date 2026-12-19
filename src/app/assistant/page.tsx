import { getAssistantWelcome } from "@/lib/queries";
import AssistantClient from "./assistant-client";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const welcome = await getAssistantWelcome();
  return <AssistantClient welcome={welcome} />;
}