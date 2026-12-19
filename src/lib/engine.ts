/* محرك نبض الذكي: تنبؤ الغياب، الموثوقية، Slots، مطابقة قائمة الانتظار، إعادة الجدولة */
import type { appointments, doctors, patients, waitlist, ClinicSettings } from "@/db/schema";
import { addDaysStr, clamp, diffDays, toHHMM, toMin, todayStr, weekdayOf } from "./format";

export type Appt = typeof appointments.$inferSelect;
export type Doctor = typeof doctors.$inferSelect;
export type Patient = typeof patients.$inferSelect;
export type WaitRow = typeof waitlist.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type RecordRow = typeof records.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type Clinic = typeof clinics.$inferSelect;

import type { invoices, messages, records, events, clinics } from "@/db/schema";

export const ACTIVE_STATUSES = ["scheduled", "confirmed", "completed"];
export const KINDS = ["كشف", "مراجعة", "إجراء", "استشارة"];
export const CANCEL_REASONS = ["اعتذار المريض", "ظرف عائلي", "تعارض مع العمل", "مرض مفاجئ", "حجز لدى طبيب آخر", "أسباب مالية"];
export const PAY_METHODS = ["مدى", "نقد", "تحويل بنكي", "تأمين طبي", "Apple Pay"];
export const SERVICES = [
  { label: "كشف عام", price: 250 },
  { label: "مراجعة", price: 150 },
  { label: "إجراء طبي", price: 450 },
  { label: "استشارة عن بُعد", price: 120 },
  { label: "تنظيف أسنان", price: 350 },
  { label: "جلسة علاج جلدي", price: 500 },
  { label: "تحاليل مخبرية", price: 180 },
];
export const PLAN_PRICES: Record<string, number> = { solo: 349, growth: 279, network: 219 };
export const PLAN_NAMES: Record<string, string> = { solo: "عيادة فردية", growth: "عيادة نامية", network: "شبكة فروع" };

export interface History {
  total: number;
  completed: number;
  noShows: number;
  cancels: number;
}

export function historyOf(appts: Appt[], patientId: number, beforeDate?: string): History {
  const h: History = { total: 0, completed: 0, noShows: 0, cancels: 0 };
  for (const a of appts) {
    if (a.patientId !== patientId) continue;
    if (beforeDate && a.date >= beforeDate) continue;
    if (a.status === "completed") { h.completed++; h.total++; }
    else if (a.status === "no_show") { h.noShows++; h.total++; }
    else if (a.status === "cancelled") { h.cancels++; h.total++; }
  }
  return h;
}

export interface RiskFactor { label: string; impact: number }
export interface Risk { score: number; level: "low" | "medium" | "high"; factors: RiskFactor[] }

/** نموذج تنبؤ قابل للتفسير: كل نقطة خطر لها سبب واضح */
export function computeRisk(a: Appt, h: History, s: ClinicSettings): Risk {
  const factors: RiskFactor[] = [];
  let score = 8;
  const add = (label: string, impact: number) => {
    if (impact === 0) return;
    factors.push({ label, impact });
    score += impact;
  };

  if (h.total > 0) {
    const rate = h.noShows / h.total;
    if (rate > 0) add(`سجل غياب سابق (${h.noShows} من ${h.total})`, Math.round(rate * 55));
    if (h.cancels > 0) add(`إلغاءات سابقة (${h.cancels})`, Math.min(12, h.cancels * 3));
    if (h.completed >= 5) add("مريض ملتزم تاريخياً", -5);
  } else {
    add("مريض جديد بلا سجل حضور", 7);
  }

  const createdDate = a.createdAt.slice(0, 10);
  const lead = diffDays(createdDate, a.date);
  if (lead > 14) add(`حجز مبكر جداً (${lead} يوماً)`, 10);
  else if (lead > 7) add(`حجز مبكر (${lead} يوماً)`, 5);

  const hour = Math.floor(toMin(a.time) / 60);
  if (hour >= 17) add("موعد مسائي (نسبة غياب أعلى)", 6);
  else if (hour < 9) add("موعد مبكر جداً", 3);
  if (weekdayOf(a.date) === 4) add("موعد الخميس (نهاية الأسبوع)", 4);

  if (a.reminder === "confirmed") add("أكد المريض الحضور", -14);
  else if (a.reminder === "declined") add("لم يتفاعل مع التذكير", 24);
  else if (a.reminder === "none") add("لم يُرسل تذكير بعد", 4);

  if (a.depositPaid > 0) add("عربون مدفوع", -16);
  if (a.kind === "مراجعة") add("موعد مراجعة (التزام أقل)", 4);

  score = clamp(Math.round(score), 2, 96);
  const level: Risk["level"] = score >= s.depositRiskThreshold ? "high" : score >= 28 ? "medium" : "low";
  return { score, level, factors };
}

export const RISK_META = {
  low: { label: "منخفض", action: "تذكير تلقائي مجدول" },
  medium: { label: "متوسط", action: "تذكير واتساب + تأكيد" },
  high: { label: "مرتفع", action: "عربون + مكالمة تأكيد" },
} as const;

/** درجة موثوقية المريض (0-99) */
export function reliability(h: History): number {
  if (h.total === 0) return 70;
  return clamp(Math.round(62 + h.completed * 4 - h.noShows * 18 - h.cancels * 7), 5, 99);
}

export function feeFor(doctor: Doctor, kind: string): number {
  if (kind === "إجراء") return Math.round((doctor.fee * 1.6) / 10) * 10;
  if (kind === "مراجعة") return Math.round((doctor.fee * 0.6) / 10) * 10;
  if (kind === "استشارة") return Math.round((doctor.fee * 0.5) / 10) * 10;
  return doctor.fee;
}

export function suggestDeposit(riskScore: number, fee: number, s: ClinicSettings): number {
  if (riskScore < s.depositRiskThreshold) return 0;
  return Math.ceil((fee * s.depositPercent) / 100 / 5) * 5;
}

/* ---------- إدارة الشواغر ---------- */

export interface Busy { id?: number; doctorId: number; date: string; time: string; durationMin: number }

export function busyOf(appts: Appt[]): Busy[] {
  return appts
    .filter((a) => ACTIVE_STATUSES.includes(a.status))
    .map((a) => ({ id: a.id, doctorId: a.doctorId, date: a.date, time: a.time, durationMin: a.durationMin }));
}

export function isFree(busy: Busy[], doctorId: number, date: string, time: string, dur: number, ignoreId?: number): boolean {
  const start = toMin(time);
  const end = start + dur;
  for (const b of busy) {
    if (b.doctorId !== doctorId || b.date !== date) continue;
    if (ignoreId !== undefined && b.id === ignoreId) continue;
    const bs = toMin(b.time);
    if (start < bs + b.durationMin && bs < end) return false;
  }
  return true;
}

export function freeSlots(doctor: Doctor, date: string, busy: Busy[], dur?: number, minTime?: string): string[] {
  if (!doctor.workDays.includes(weekdayOf(date))) return [];
  const duration = dur ?? doctor.slotMinutes;
  const out: string[] = [];
  const end = toMin(doctor.workEnd);
  const floor = minTime ? toMin(minTime) : 0;
  for (let t = toMin(doctor.workStart); t + duration <= end; t += doctor.slotMinutes) {
    if (t < floor) continue;
    const time = toHHMM(t);
    if (isFree(busy, doctor.id, date, time, duration)) out.push(time);
  }
  return out;
}

export function nextSlots(doctor: Doctor, busy: Busy[], fromDate: string, count: number, days = 12, minTime?: string): { date: string; time: string }[] {
  const out: { date: string; time: string }[] = [];
  for (let d = 0; d <= days && out.length < count; d++) {
    const date = addDaysStr(fromDate, d);
    const slots = freeSlots(doctor, date, busy, undefined, d === 0 ? minTime : undefined);
    for (const time of slots) {
      out.push({ date, time });
      if (out.length >= count) break;
    }
  }
  return out;
}

/* ---------- مطابقة قائمة الانتظار ---------- */

export function waitScore(w: WaitRow, rel: number, slot: { date: string; doctorId: number }, today = todayStr()): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  if (w.urgency === "urgent") { score += 40; reasons.push("حالة عاجلة"); }
  else if (w.urgency === "soon") { score += 25; reasons.push("يحتاج موعداً قريباً"); }
  else { score += 12; reasons.push("مرن بالمواعيد"); }

  if (w.doctorId === slot.doctorId) { score += 20; reasons.push("نفس الطبيب المطلوب"); }
  else if (!w.doctorId) { score += 10; reasons.push("يقبل أي طبيب متاح"); }

  if (w.days.includes(weekdayOf(slot.date))) { score += 12; reasons.push("اليوم يناسب تفضيلاته"); }

  const relPts = Math.round(rel / 5);
  score += relPts;
  reasons.push(`موثوقية ${rel}%`);

  const waitDays = Math.max(0, diffDays(w.createdAt.slice(0, 10), today));
  const fair = Math.min(10, waitDays);
  if (fair > 0) { score += fair; reasons.push(`ينتظر منذ ${waitDays} يوم`); }

  return { score: Math.min(99, score), reasons };
}

/* ---------- إعادة الجدولة الدومينو ---------- */

export interface Move {
  apptId: number;
  patientName: string;
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
}

export function dominoPlan(doctor: Doctor, date: string, dayAppts: (Appt & { patientName: string })[], allAppts: Appt[]): Move[] {
  const affected = dayAppts
    .filter((a) => a.doctorId === doctor.id && a.date === date && (a.status === "scheduled" || a.status === "confirmed"))
    .sort((a, b) => toMin(a.time) - toMin(b.time));
  const movingIds = new Set(affected.map((a) => a.id));
  const busy = busyOf(allAppts.filter((a) => !movingIds.has(a.id)));
  const moves: Move[] = [];
  for (const a of affected) {
    const slot = nextSlots(doctor, busy, addDaysStr(date, 1), 1, 14)[0];
    if (!slot) continue;
    moves.push({ apptId: a.id, patientName: a.patientName, fromDate: date, fromTime: a.time, toDate: slot.date, toTime: slot.time });
    busy.push({ id: a.id, doctorId: doctor.id, date: slot.date, time: slot.time, durationMin: a.durationMin });
  }
  return moves;
}

/* ---------- أنواع النتائج ---------- */

export interface ActionResult { ok: boolean; message: string }

export type AssistantActionId =
  | "summaryToday"
  | "backfillWeek"
  | "remindTomorrow"
  | "riskReport"
  | "depositPlan"
  | "roiReport"
  | "reliabilityTop";

export interface AssistantReply {
  lines: string[];
  cards?: { label: string; value: string; tone?: "ok" | "warn" | "bad" | "info" }[];
  actions?: { id: AssistantActionId; label: string }[];
  links?: { href: string; label: string }[];
}

/** تطبيع النص العربي للبحث وفهم الأوامر */
export function normalizeAr(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .trim();
}

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  scheduled: { label: "مجدول", tone: "info" },
  confirmed: { label: "مؤكد", tone: "ok" },
  completed: { label: "مكتمل", tone: "brand" },
  cancelled: { label: "ملغي", tone: "warn" },
  no_show: { label: "لم يحضر", tone: "bad" },
};

export const REMINDER_META: Record<string, { label: string; tone: string }> = {
  none: { label: "بلا تذكير", tone: "muted" },
  sent: { label: "تذكير مُرسل", tone: "info" },
  confirmed: { label: "أكد الحضور", tone: "ok" },
  declined: { label: "بلا رد", tone: "bad" },
};