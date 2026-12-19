import { getAppointments } from "@/lib/queries";
import { todayStr } from "@/lib/format";
import Board from "./board";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ date?: string; doctor?: string; new?: string }> }) {
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayStr();
  const doctorId = sp.doctor ? Number(sp.doctor) || 0 : 0;
  const data = await getAppointments(date, doctorId);
  return <Board data={data} initialNew={sp.new === "1"} />;
}