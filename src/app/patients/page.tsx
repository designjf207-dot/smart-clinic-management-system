import { getPatients } from "@/lib/queries";
import PatientsClient from "./patients-client";

export const dynamic = "force-dynamic";

export default async function PatientsPage() {
  const data = await getPatients();
  return <PatientsClient data={data} />;
}