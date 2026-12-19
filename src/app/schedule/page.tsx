import { getSchedule, saturdayOf } from "@/lib/queries";
import { todayStr } from "@/lib/format";
import ScheduleClient from "./schedule-client";

export const dynamic = "force-dynamic";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ week?: string; doctor?: string }> }) {
  const sp = await searchParams;
  const base = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : todayStr();
  const weekStart = saturdayOf(base);
  const data = await getSchedule(weekStart);
  const doctorId = sp.doctor ? Number(sp.doctor) || data.doctors[0]?.id : data.doctors[0]?.id;
  return <ScheduleClient data={data} doctorId={doctorId ?? 0} />;
}