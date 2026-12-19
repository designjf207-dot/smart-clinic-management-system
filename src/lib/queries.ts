/* طبقة الاستعلامات: كل صفحات التطبيق تقرأ من هنا (بيانات قابلة للتسلسل بالكامل) */
import { db } from "@/db";
import { clinics, doctors, patients, appointments, waitlist, invoices, messages, records, events } from "@/db/schema";
import { seed } from "./seed";
import {
  ACTIVE_STATUSES, PLAN_PRICES, busyOf, computeRisk, historyOf, reliability, waitScore,
  type Appt, type Clinic, type Doctor, type EventRow, type History, type Invoice, type Message,
  type Patient, type RecordRow, type Risk, type WaitRow,
} from "./engine";
import { addDaysStr, diffDays, todayStr, weekdayOf, WEEKDAYS_SHORT, toMin, nowTimeStr, fmtDateShort } from "./format";

const g = globalThis as typeof globalThis & { __nabdhReady?: Promise<Clinic> };

export async function ensureReady(): Promise<Clinic> {
  if (!g.__nabdhReady) {
    g.__nabdhReady = (async () => {
      const rows = await db.select().from(clinics).limit(1);
      if (rows.length > 0) return rows[0];
      await seed();
      const again = await db.select().from(clinics).limit(1);
      return again[0];
    })().catch((e) => {
      g.__nabdhReady = undefined;
      throw e;
    });
  }
  return g.__nabdhReady;
}

async function base() {
  const clinic = await ensureReady();
  const [docs, pats, appts] = await Promise.all([
    db.select().from(doctors),
    db.select().from(patients),
    db.select().from(appointments),
  ]);
  return { clinic, docs, pats, appts };
}

export interface ApptView extends Appt {
  patientName: string;
  patientPhone: string;
  doctorName: string;
  doctorColor: string;
  specialty: string;
  risk: Risk;
  reliability: number;
}

function views(appts: Appt[], docs: Doctor[], pats: Patient[], clinic: Clinic, scope: Appt[]): ApptView[] {
  const dm = new Map(docs.map((d) => [d.id, d]));
  const pm = new Map(pats.map((p) => [p.id, p]));
  return appts.map((a) => {
    const doc = dm.get(a.doctorId)!;
    const pat = pm.get(a.patientId)!;
    const h = historyOf(scope, a.patientId, a.date);
    return {
      ...a,
      patientName: pat?.name ?? "مريض",
      patientPhone: pat?.phone ?? "",
      doctorName: doc?.name ?? "",
      doctorColor: doc?.color ?? "#0E8F7E",
      specialty: doc?.specialty ?? "",
      risk: computeRisk(a, h, clinic.settings),
      reliability: reliability(historyOf(scope, a.patientId)),
    };
  });
}

export interface PatientLite {
  id: number; name: string; phone: string; tags: string[]; gender: string; birthYear: number;
  history: History; reliability: number;
}

function patientLites(pats: Patient[], appts: Appt[]): PatientLite[] {
  return pats.map((p) => {
    const h = historyOf(appts, p.id);
    return { id: p.id, name: p.name, phone: p.phone, tags: p.tags, gender: p.gender, birthYear: p.birthYear, history: h, reliability: reliability(h) };
  });
}

/* ---------------- لوحة القيادة ---------------- */

export async function getDashboard() {
  const { clinic, docs, pats, appts } = await base();
  const today = todayStr();
  const monthStart = `${today.slice(0, 8)}01`;
  const now = nowTimeStr();
  const evs = await db.select().from(events);
  const wl = await db.select().from(waitlist);

  const all = views(appts, docs, pats, clinic, appts);
  const todayAppts = all.filter((a) => a.date === today).sort((a, b) => toMin(a.time) - toMin(b.time));
  const month = appts.filter((a) => a.date >= monthStart && a.date <= today);
  const monthCompleted = month.filter((a) => a.status === "completed");
  const monthNoShow = month.filter((a) => a.status === "no_show");
  const monthCancelled = month.filter((a) => a.status === "cancelled");
  const recovered = evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) >= monthStart).reduce((s, e) => s + e.amount, 0);
  const lost = monthNoShow.reduce((s, a) => s + a.fee, 0);
  const revenue = monthCompleted.reduce((s, a) => s + a.fee, 0);
  const planCost = PLAN_PRICES[clinic.plan] * docs.length;
  const noShowRate = monthCompleted.length + monthNoShow.length > 0 ? (monthNoShow.length / (monthCompleted.length + monthNoShow.length)) * 100 : 0;

  const upcomingHigh = all
    .filter((a) => a.date >= today && a.date <= addDaysStr(today, 7) && (a.status === "scheduled" || a.status === "confirmed") && a.risk.level === "high")
    .sort((a, b) => b.risk.score - a.risk.score)
    .slice(0, 5);

  const gaps = all.filter((a) => a.status === "cancelled" && a.date >= today && a.date <= addDaysStr(today, 2));
  const nextAppt = todayAppts.find((a) => a.time >= now && (a.status === "scheduled" || a.status === "confirmed")) ?? null;

  const weekSeries = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysStr(today, i - 6);
    return {
      label: WEEKDAYS_SHORT[weekdayOf(date)],
      value: appts.filter((a) => a.date === date && a.status === "completed").reduce((s, a) => s + a.fee, 0),
      recovered: evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) === date).reduce((s, e) => s + e.amount, 0),
    };
  });

  const last30 = appts.filter((a) => a.date >= addDaysStr(today, -30) && a.date <= today);
  const statusMix = ["completed", "confirmed", "scheduled", "cancelled", "no_show"].map((st) => ({
    status: st,
    count: last30.filter((a) => a.status === st).length,
  }));

  const feed = [...evs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 9);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "صباح الخير" : hour < 17 ? "مساء الخير" : "مساء النور";

  return {
    clinic, greeting, today, nextAppt,
    kpis: {
      revenue, lost, recovered, roi: planCost > 0 ? recovered / planCost : 0, planCost,
      noShowRate, cancelledCount: monthCancelled.length,
      todayCount: todayAppts.filter((a) => ACTIVE_STATUSES.includes(a.status)).length,
      todayExpected: todayAppts.filter((a) => ACTIVE_STATUSES.includes(a.status)).reduce((s, a) => s + a.fee, 0),
      waiting: wl.filter((w) => w.status === "waiting").length,
      gapsCount: gaps.length, gapsValue: gaps.reduce((s, a) => s + a.fee, 0),
      doctorsCount: docs.length, patientsCount: pats.length,
    },
    todayAppts, upcomingHigh, weekSeries, statusMix, feed,
  };
}

/* ---------------- المواعيد ---------------- */

export async function getAppointments(date: string, doctorId: number) {
  const { clinic, docs, pats, appts } = await base();
  const today = todayStr();
  const all = views(appts, docs, pats, clinic, appts);
  const day = all.filter((a) => a.date === date && (doctorId === 0 || a.doctorId === doctorId)).sort((a, b) => toMin(a.time) - toMin(b.time));
  const weekStrip = Array.from({ length: 7 }, (_, i) => {
    const d = addDaysStr(today, i);
    const list = appts.filter((a) => a.date === d);
    return { date: d, total: list.filter((a) => ACTIVE_STATUSES.includes(a.status)).length, issues: list.filter((a) => a.status === "cancelled" || a.status === "no_show").length };
  });
  const wl = (await db.select().from(waitlist)).filter((w) => w.status === "waiting");
  const pm = new Map(pats.map((p) => [p.id, p]));
  const waitingLite = wl.map((w) => ({
    ...w,
    patientName: pm.get(w.patientId)?.name ?? "",
    reliability: reliability(historyOf(appts, w.patientId)),
  }));
  return {
    clinic, date, doctorId, day, weekStrip, doctors: docs,
    patientsLite: patientLites(pats, appts),
    futureBusy: busyOf(appts.filter((a) => a.date >= today)),
    waitingLite,
  };
}

/* ---------------- المرضى ---------------- */

export async function getPatients() {
  const { clinic, docs, pats, appts } = await base();
  const invs = await db.select().from(invoices);
  const today = todayStr();
  const all = views(appts, docs, pats, clinic, appts);
  const rows = pats.map((p) => {
    const h = historyOf(appts, p.id);
    const mine = appts.filter((a) => a.patientId === p.id);
    const lastVisit = mine.filter((a) => a.status === "completed").map((a) => a.date).sort().pop() ?? null;
    const next = all.filter((a) => a.patientId === p.id && a.date >= today && (a.status === "scheduled" || a.status === "confirmed")).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
    const balance = invs.filter((i) => i.patientId === p.id && i.status !== "paid" && i.status !== "draft").reduce((s, i) => s + i.total, 0);
    return { ...p, history: h, reliability: reliability(h), lastVisit, next, balance };
  });
  return { clinic, rows, patientsCount: pats.length };
}

export async function getPatient(id: number) {
  const { clinic, docs, pats, appts } = await base();
  const pat = pats.find((p) => p.id === id);
  if (!pat) return null;
  const [invs, msgs, recs, evs] = await Promise.all([
    db.select().from(invoices), db.select().from(messages), db.select().from(records), db.select().from(events),
  ]);
  const all = views(appts.filter((a) => a.patientId === id), docs, pats, clinic, appts).sort((a, b) => b.date.localeCompare(a.date) || toMin(b.time) - toMin(a.time));
  const h = historyOf(appts, id);
  const myInvs = invs.filter((i) => i.patientId === id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return {
    clinic, patient: pat, appts: all, history: h, reliability: reliability(h),
    invoices: myInvs,
    balance: myInvs.filter((i) => i.status !== "paid" && i.status !== "draft").reduce((s, i) => s + i.total, 0),
    totalPaid: myInvs.filter((i) => i.status === "paid").reduce((s, i) => s + i.total, 0),
    messages: msgs.filter((m) => m.patientId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10),
    records: recs.filter((r) => r.patientId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    audit: evs.filter((e) => e.patientId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
    doctors: docs,
  };
}

/* ---------------- قائمة الانتظار ---------------- */

export interface WaitView extends WaitRow { patientName: string; patientPhone: string; reliability: number; offerDoctorName: string }

export async function getWaitlist() {
  const { clinic, docs, pats, appts } = await base();
  const today = todayStr();
  const wl = await db.select().from(waitlist);
  const pm = new Map(pats.map((p) => [p.id, p]));
  const dm = new Map(docs.map((d) => [d.id, d]));
  const wv: WaitView[] = wl.map((w) => ({
    ...w,
    patientName: pm.get(w.patientId)?.name ?? "",
    patientPhone: pm.get(w.patientId)?.phone ?? "",
    reliability: reliability(historyOf(appts, w.patientId)),
    offerDoctorName: w.offerDoctorId ? dm.get(w.offerDoctorId)?.name ?? "" : "",
  }));
  const waiting = wv.filter((w) => w.status === "waiting");
  const offered = wv.filter((w) => w.status === "offered");
  const booked = wv.filter((w) => w.status === "booked");

  const gaps = appts
    .filter((a) => a.status === "cancelled" && a.date >= today && a.date <= addDaysStr(today, 7))
    .sort((a, b) => a.date.localeCompare(b.date) || toMin(a.time) - toMin(b.time))
    .map((a) => {
      const doc = dm.get(a.doctorId)!;
      const matches = waiting
        .map((w) => ({ wait: w, ...waitScore(w, w.reliability, { date: a.date, doctorId: a.doctorId }, today) }))
        .sort((x, y) => y.score - x.score)
        .slice(0, 3);
      return { appt: a, doctorName: doc.name, doctorColor: doc.color, oldPatientName: pm.get(a.patientId)?.name ?? "", matches };
    });

  const evs = await db.select().from(events);
  const monthStart = `${today.slice(0, 8)}01`;
  return {
    clinic, waiting, offered, booked, gaps, doctors: docs,
    patientsLite: patientLites(pats, appts),
    stats: {
      waiting: waiting.length, offered: offered.length,
      potential: gaps.reduce((s, g) => s + g.appt.fee, 0),
      recoveredMonth: evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) >= monthStart).reduce((s, e) => s + e.amount, 0),
    },
  };
}

/* ---------------- الفواتير ---------------- */

export async function getBilling() {
  const { clinic, docs, pats, appts } = await base();
  const today = todayStr();
  const monthStart = `${today.slice(0, 8)}01`;
  const invs = await db.select().from(invoices);
  const pm = new Map(pats.map((p) => [p.id, p]));
  const rows = invs.map((i) => ({ ...i, patientName: pm.get(i.patientId)?.name ?? "", overdueDays: i.status !== "paid" ? Math.max(0, diffDays(i.dueAt, today)) : 0 }))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.id - a.id);
  const deposits = appts.filter((a) => a.depositPaid > 0 && a.date >= today && ACTIVE_STATUSES.includes(a.status))
    .map((a) => ({ ...a, patientName: pm.get(a.patientId)?.name ?? "", doctorName: docs.find((d) => d.id === a.doctorId)?.name ?? "" }));
  return {
    clinic, rows, deposits, patientsLite: patientLites(pats, appts),
    stats: {
      collected: invs.filter((i) => i.status === "paid" && (i.paidAt ?? "").slice(0, 10) >= monthStart).reduce((s, i) => s + i.total, 0),
      outstanding: invs.filter((i) => i.status === "sent").reduce((s, i) => s + i.total, 0),
      overdue: invs.filter((i) => i.status === "overdue" || (i.status === "sent" && i.dueAt < today)).reduce((s, i) => s + i.total, 0),
      depositsHeld: deposits.reduce((s, d) => s + d.depositPaid, 0),
      paidCount: invs.filter((i) => i.status === "paid").length,
    },
  };
}

/* ---------------- جدول الأطباء ---------------- */

export async function getSchedule(weekStart: string) {
  const { clinic, docs, pats, appts } = await base();
  const days = Array.from({ length: 6 }, (_, i) => addDaysStr(weekStart, i));
  const end = days[5];
  const all = views(appts.filter((a) => a.date >= weekStart && a.date <= end), docs, pats, clinic, appts);
  return { clinic, doctors: docs, days, appts: all, weekStart, today: todayStr() };
}

export function saturdayOf(date: string): string {
  const wd = weekdayOf(date);
  return addDaysStr(date, -((wd + 1) % 7));
}

/* ---------------- التقارير ---------------- */

export async function getInsights() {
  const { clinic, docs, pats, appts } = await base();
  const today = todayStr();
  const from = addDaysStr(today, -29);
  const evs = await db.select().from(events);
  const range = appts.filter((a) => a.date >= from && a.date <= today);
  const done = range.filter((a) => a.status === "completed");
  const nos = range.filter((a) => a.status === "no_show");
  const canc = range.filter((a) => a.status === "cancelled");

  const dayOrder = [6, 0, 1, 2, 3, 4];
  const hours = Array.from({ length: 12 }, (_, i) => i + 8);
  const heat = dayOrder.map((wd) => ({
    wd,
    cells: hours.map((h) => {
      const cell = range.filter((a) => weekdayOf(a.date) === wd && Math.floor(toMin(a.time) / 60) === h && (a.status === "completed" || a.status === "no_show"));
      const ns = cell.filter((a) => a.status === "no_show").length;
      return { h, n: cell.length, rate: cell.length > 0 ? (ns / cell.length) * 100 : 0 };
    }),
  }));
  let worst: { wd: number; h: number; rate: number; n: number } | null = null;
  for (const row of heat) for (const c of row.cells) {
    if (c.n >= 3 && (!worst || c.rate > worst.rate)) worst = { wd: row.wd, h: c.h, rate: c.rate, n: c.n };
  }

  const reasons = new Map<string, number>();
  for (const a of canc) reasons.set(a.cancelReason ?? "غير محدد", (reasons.get(a.cancelReason ?? "غير محدد") ?? 0) + 1);
  const reasonRows = [...reasons.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

  const doctorPerf = docs.map((d) => {
    const mine = range.filter((a) => a.doctorId === d.id);
    const c = mine.filter((a) => a.status === "completed");
    const n = mine.filter((a) => a.status === "no_show");
    return {
      id: d.id, name: d.name, specialty: d.specialty, color: d.color,
      revenue: c.reduce((s, a) => s + a.fee, 0), completed: c.length, noShows: n.length,
      rate: c.length + n.length > 0 ? (n.length / (c.length + n.length)) * 100 : 0,
    };
  }).sort((a, b) => b.revenue - a.revenue);

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = addDaysStr(today, -((7 - i) * 7) + 1);
    const end = addDaysStr(start, 6);
    return {
      label: fmtDateShort(start),
      completed: appts.filter((a) => a.date >= start && a.date <= end && a.status === "completed").reduce((s, a) => s + a.fee, 0),
      recovered: evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) >= start && e.createdAt.slice(0, 10) <= end).reduce((s, e) => s + e.amount, 0),
    };
  });

  const recoveredTotal = evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) >= from).reduce((s, e) => s + e.amount, 0);
  const lostTotal = nos.reduce((s, a) => s + a.fee, 0);
  const funnel = {
    booked: range.length,
    confirmed: range.filter((a) => a.reminder === "confirmed").length,
    completed: done.length, cancelled: canc.length, noShow: nos.length,
  };
  return { clinic, heat, hours, worst, reasonRows, doctorPerf, weeks, recoveredTotal, lostTotal, funnel, patientsCount: pats.length };
}

/* ---------------- الإعدادات والباقات ---------------- */

export async function getSettingsPage() {
  const { clinic, docs, pats, appts } = await base();
  const msgs = await db.select().from(messages);
  return { clinic, counts: { doctors: docs.length, patients: pats.length, appts: appts.length, messages: msgs.length } };
}

export async function getPricing() {
  const { clinic, docs, appts } = await base();
  const today = todayStr();
  const monthStart = `${today.slice(0, 8)}01`;
  const evs = await db.select().from(events);
  return {
    clinic, doctorsCount: docs.length,
    recoveredMonth: evs.filter((e) => e.kind === "recovery" && e.createdAt.slice(0, 10) >= monthStart).reduce((s, e) => s + e.amount, 0),
    lostMonth: appts.filter((a) => a.status === "no_show" && a.date >= monthStart && a.date <= today).reduce((s, a) => s + a.fee, 0),
  };
}

export async function getAssistantWelcome() {
  const d = await getDashboard();
  return {
    clinicName: d.clinic.name,
    todayCount: d.kpis.todayCount,
    gaps: d.kpis.gapsCount,
    highRisk: d.upcomingHigh.length,
    recovered: d.kpis.recovered,
  };
}

export type { Appt, Doctor, Patient, WaitRow, Invoice, Message, RecordRow, EventRow, Clinic, Risk, History };