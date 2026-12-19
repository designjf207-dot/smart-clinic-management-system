import { getSettingsPage } from "@/lib/queries";
import SettingsClient from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const data = await getSettingsPage();
  return <SettingsClient data={data} />;
}