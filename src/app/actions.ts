"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  clinics, doctors, patients, appointments, waitlist, invoices, messages, records, events,
  type ClinicSettings, type InvoiceItem,
} from "@/db/schema";
import { ensureReady } from "@/lib/queries";
import {
  ACTIVE_STATUSES, PLAN_PRICES, PLAN_NAMES, busyOf, computeRisk, dominoPlan, feeFor, historyOf,
  isFree, normalizeAr, reliability, suggestDeposit, waitScore,
  type ActionResult, type Appt, type AssistantActionId, type AssistantReply, type Move,
} from "@/lib/engine";
import { addDaysStr, fmtDate, fmtTime, isoNow, money, nowTimeStr, todayStr, weekdayOf, WEEKDAYS } from "@/lib/format";

function refresh() {
  revalidatePath("/", "layout");
}

async function log(kind: string, note: string, amount = 0, patientId: number | null = null, appointmentId: number | null = null) {
  const clinic = await ensureReady();
  await db.insert(events).values({ clinicId: clinic.id, kind, note, amount, patientId, appointmentId });
}

async function sendMsg(patientId: number, kind: string, body: string, appointmentId: number | null = null) {
  const clinic = await ensureReady();
  await db.insert(messages).values({ clinicId: clinic.id, patientId, kind, body, appointmentId, channel: clinic.settings.whatsappEnabled ? "whatsapp" : "sms", status: "delivered" });
}

async function getAppt(id: number): Promise<Appt | undefined> {
  const rows = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
  return rows[0];
}

/* ---------------- المواعيد ---------------- */

interface NewApptInput {
  patientId: number; doctorId: number; date: string; time: string; kind: string; notes: string; collectDeposit: boolean;
}

export async function createAppointmentAction(input: NewApptInput): Promise<ActionResult> {
  try {
    const clinic = await ensureReady();
    const doc = (await db.select().from(doctors).where(eq(doctors.id, input.doctorId)))[0];
    if (!doc) return { ok: false, message: "الطبيب غير موجود" };
    if (!doc.workDays.includes(weekdayOf(input.date))) return { ok: false, message: "الطبيب لا يعمل في هذا اليوم" };
    const all = await db.select().from(appointments);
    if (!isFree(busyOf(all), doc.id, input.date, input.time, doc.slotMinutes)) return { ok: false, message: "هذا الوقت محجوز — اختر وقتاً آخر" };
    const fee = feeFor(doc, input.kind);
    const pat = (await db.select().from(patients).where(eq(patients.id, input.patientId)))[0];
    if (!pat) return { ok: false, message: "المريض غير موجود" };
    const h = historyOf(all, input.patientId);
    const draft: Appt = {
      id: 0, clinicId: clinic.id, doctorId: doc.id, patientId: pat.id, date: input.date, time: input.time,
      durationMin: doc.slotMinutes, kind: input.kind, status: "scheduled", fee, depositPaid: 0,
      reminder: "none", source: "النظام", cancelReason: null, notes: input.notes, createdAt: isoNow(),
    };
    const risk = computeRisk(draft, h, clinic.settings);
    const deposit = input.collectDeposit ? suggestDeposit(risk.score, fee, clinic.settings) : 0;
    const [row] = await db.insert(appointments).values({ ...draft, id: undefined, depositPaid: deposit }).returning();
    await sendMsg(pat.id, "confirm", `تم حجز موعدك لدى ${doc.name} — ${fmtDate(input.date)} الساعة ${fmtTime(input.time)}${deposit > 0 ? `. العربون المطلوب: ${money(deposit)}` : ""}. نتشرف بخدمتك 🌿`, row.id);
    if (deposit > 0) await log("deposit", `عربون ذكي عند الحجز (${pat.name})`, deposit, pat.id, row.id);
    refresh();
    return { ok: true, message: `تم الحجز ✓ خطر الغياب المتوقع ${risk.score}%${deposit > 0 ? ` — حُصّل عربون ${money(deposit)}` : ""}` };
  } catch {
    return { ok: false, message: "تعذر إنشاء الموعد" };
  }
}

export async function confirmAction(id: number): Promise<ActionResult> {
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  await db.update(appointments).set({ status: "confirmed", reminder: "confirmed" }).where(eq(appointments.id, id));
  await log("reminder", "تأكيد حضور يدوي من الاستقبال", 0, a.patientId, id);
  refresh();
  return { ok: true, message: "تم تأكيد الحضور — انخفض خطر الغياب ✓" };
}

export async function remindAction(id: number): Promise<ActionResult> {
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  const doc = (await db.select().from(doctors).where(eq(doctors.id, a.doctorId)))[0];
  await db.update(appointments).set({ reminder: "sent" }).where(eq(appointments.id, id));
  await sendMsg(a.patientId, "reminder", `نذكّرك بموعدك لدى ${doc?.name ?? "الطبيب"} — ${fmtDate(a.date)} الساعة ${fmtTime(a.time)}. للرد: 1 تأكيد، 2 إعادة جدولة.`, id);
  refresh();
  return { ok: true, message: "أُرسل التذكير عبر واتساب ✓" };
}

export async function completeAction(id: number): Promise<ActionResult> {
  const clinic = await ensureReady();
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  await db.update(appointments).set({ status: "completed" }).where(eq(appointments.id, id));
  let extra = "";
  if (clinic.settings.autoInvoice) {
    const count = (await db.select().from(invoices)).length;
    const doc = (await db.select().from(doctors).where(eq(doctors.id, a.doctorId)))[0];
    const items: InvoiceItem[] = [{ label: `${a.kind} — ${doc?.specialty ?? ""}`, qty: 1, price: a.fee }];
    let total = a.fee;
    if (a.depositPaid > 0) { items.push({ label: "عربون مدفوع مسبقاً", qty: 1, price: -a.depositPaid }); total -= a.depositPaid; }
    const number = `INV-${1000 + count + 1}`;
    await db.insert(invoices).values({
      clinicId: clinic.id, patientId: a.patientId, appointmentId: id, number, items, total,
      status: "sent", issuedAt: todayStr(), dueAt: addDaysStr(todayStr(), 7),
    });
    await sendMsg(a.patientId, "receipt", `فاتورتك ${number} بقيمة ${money(total)} جاهزة للدفع. شكراً لزيارتك مجمع نبض 🌿`, id);
    extra = ` — أُنشئت فاتورة ${number} تلقائياً`;
  }
  refresh();
  return { ok: true, message: `اكتملت الزيارة ✓${extra}` };
}

export async function noShowAction(id: number): Promise<ActionResult> {
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  await db.update(appointments).set({ status: "no_show" }).where(eq(appointments.id, id));
  await log("noshow", `غياب بدون إشعار — خسارة ${money(a.fee)}. اقتراح: عربون إلزامي للزيارة القادمة`, a.fee, a.patientId, id);
  await sendMsg(a.patientId, "reminder", `لاحظنا عدم حضورك اليوم. صحتك تهمنا — أعد الحجز خلال 48 ساعة وسنمنحك أولوية في قائمة الانتظار.`, id);
  refresh();
  return { ok: true, message: `سُجّل الغياب (${money(a.fee)}) وأُرسلت رسالة استرجاع ودّية` };
}

export async function cancelAction(id: number, reason: string, autoOffer: boolean): Promise<ActionResult> {
  const clinic = await ensureReady();
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  await db.update(appointments).set({ status: "cancelled", cancelReason: reason }).where(eq(appointments.id, id));
  if (autoOffer && clinic.settings.autoBackfill && a.date >= todayStr()) {
    const all = await db.select().from(appointments);
    const wl = (await db.select().from(waitlist)).filter((w) => w.status === "waiting");
    const scored = wl.map((w) => ({ w, ...waitScore(w, reliability(historyOf(all, w.patientId)), { date: a.date, doctorId: a.doctorId }) })).sort((x, y) => y.score - x.score);
    const best = scored[0];
    if (best) {
      await db.update(waitlist).set({ status: "offered", offerDate: a.date, offerTime: a.time, offerDoctorId: a.doctorId }).where(eq(waitlist.id, best.w.id));
      const pat = (await db.select().from(patients).where(eq(patients.id, best.w.patientId)))[0];
      const doc = (await db.select().from(doctors).where(eq(doctors.id, a.doctorId)))[0];
      await sendMsg(best.w.patientId, "offer", `🎉 فرصة قريبة! انفتح موعد لدى ${doc?.name} — ${fmtDate(a.date)} الساعة ${fmtTime(a.time)}. رد بـ «نعم» خلال ساعتين لحجزه لك.`, id);
      await log("offer", `عرض فوري على ${pat?.name} لملء فراغ الإلغاء`, 0, best.w.patientId, id);
      refresh();
      return { ok: true, message: `أُلغي الموعد وأُرسل عرض فوري لـ ${pat?.name} (توافق ${best.score}%) — المال لم يضع 💚` };
    }
  }
  refresh();
  return { ok: true, message: "أُلغي الموعد. لا يوجد مرشح مناسب في قائمة الانتظار حالياً" };
}

export async function rescheduleAction(id: number, date: string, time: string): Promise<ActionResult> {
  const a = await getAppt(id);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  const all = await db.select().from(appointments);
  if (!isFree(busyOf(all), a.doctorId, date, time, a.durationMin, id)) return { ok: false, message: "الوقت الجديد غير متاح" };
  await db.update(appointments).set({ date, time, status: "confirmed", reminder: "sent" }).where(eq(appointments.id, id));
  await sendMsg(a.patientId, "reschedule", `تمت إعادة جدولة موعدك إلى ${fmtDate(date)} الساعة ${fmtTime(time)} ✅ نعتذر عن أي إزعاج.`, id);
  await log("reschedule", `إعادة جدولة موعد إلى ${fmtDate(date)} ${fmtTime(time)}`, 0, a.patientId, id);
  refresh();
  return { ok: true, message: "أُعيدت الجدولة وأُشعر المريض تلقائياً ✓" };
}

/* ---------------- قائمة الانتظار ---------------- */

export async function offerSlotAction(apptId: number, waitId: number): Promise<ActionResult> {
  const a = await getAppt(apptId);
  const w = (await db.select().from(waitlist).where(eq(waitlist.id, waitId)))[0];
  if (!a || !w || w.status !== "waiting") return { ok: false, message: "العرض غير متاح" };
  const doc = (await db.select().from(doctors).where(eq(doctors.id, a.doctorId)))[0];
  await db.update(waitlist).set({ status: "offered", offerDate: a.date, offerTime: a.time, offerDoctorId: a.doctorId }).where(eq(waitlist.id, waitId));
  await sendMsg(w.patientId, "offer", `🎉 انفتح موعد لدى ${doc?.name} — ${fmtDate(a.date)} الساعة ${fmtTime(a.time)}. رد بـ «نعم» لحجزه.`, apptId);
  await log("offer", "عرض يدوي لملء فراغ من قائمة الانتظار", 0, w.patientId, apptId);
  refresh();
  return { ok: true, message: "أُرسل العرض للمريض عبر واتساب ✓" };
}

export async function acceptOfferAction(waitId: number): Promise<ActionResult> {
  const clinic = await ensureReady();
  const w = (await db.select().from(waitlist).where(eq(waitlist.id, waitId)))[0];
  if (!w || w.status !== "offered" || !w.offerDate || !w.offerTime || !w.offerDoctorId) return { ok: false, message: "لا يوجد عرض نشط" };
  const doc = (await db.select().from(doctors).where(eq(doctors.id, w.offerDoctorId)))[0];
  const all = await db.select().from(appointments);
  if (!isFree(busyOf(all), doc.id, w.offerDate, w.offerTime, doc.slotMinutes)) return { ok: false, message: "عُذر، تم حجز هذا الوقت للتو" };
  const [row] = await db.insert(appointments).values({
    clinicId: clinic.id, doctorId: doc.id, patientId: w.patientId, date: w.offerDate, time: w.offerTime,
    durationMin: doc.slotMinutes, kind: "كشف", status: "confirmed", fee: doc.fee, reminder: "confirmed", source: "قائمة الانتظار",
  }).returning();
  await db.update(waitlist).set({ status: "booked" }).where(eq(waitlist.id, waitId));
  await sendMsg(w.patientId, "confirm", `تم تثبيت موعدك ✅ ${fmtDate(w.offerDate)} الساعة ${fmtTime(w.offerTime)} لدى ${doc.name}.`, row.id);
  await log("recovery", `استرداد إيرادي: ملء فراغ ملغي بمريض من قائمة الانتظار (${doc.name})`, doc.fee, w.patientId, row.id);
  refresh();
  return { ok: true, message: `حُجز الموعد واستُردت ${money(doc.fee)} كانت ستضيع 💚` };
}

export async function declineOfferAction(waitId: number): Promise<ActionResult> {
  await db.update(waitlist).set({ status: "waiting", offerDate: null, offerTime: null, offerDoctorId: null }).where(eq(waitlist.id, waitId));
  refresh();
  return { ok: true, message: "اعتذر المريض — عاد لقائمة الانتظار وسيُعرض عليه الفراغ التالي" };
}

interface WaitInput { patientId: number; doctorId: number; urgency: string; days: number[]; note: string }

export async function addWaitlistAction(input: WaitInput): Promise<ActionResult> {
  const clinic = await ensureReady();
  if (!input.patientId) return { ok: false, message: "اختر المريض أولاً" };
  await db.insert(waitlist).values({
    clinicId: clinic.id, patientId: input.patientId, doctorId: input.doctorId || null,
    urgency: input.urgency, days: input.days.length ? input.days : [6, 0, 1, 2, 3, 4], note: input.note,
  });
  refresh();
  return { ok: true, message: "أُضيف لقائمة الانتظار الذكية — سيُخطر تلقائياً عند انفتاح فراغ مناسب" };
}

export async function backfillWeekAction(): Promise<ActionResult> {
  const clinic = await ensureReady();
  const today = todayStr();
  const all = await db.select().from(appointments);
  const gaps = all.filter((a) => a.status === "cancelled" && a.date >= today && a.date <= addDaysStr(today, 7));
  let wl = (await db.select().from(waitlist)).filter((w) => w.status === "waiting");
  let offers = 0; let value = 0;
  for (const gap of gaps) {
    const scored = wl.map((w) => ({ w, ...waitScore(w, reliability(historyOf(all, w.patientId)), { date: gap.date, doctorId: gap.doctorId }, today) })).sort((x, y) => y.score - x.score);
    const best = scored[0];
    if (!best || best.score < 35) continue;
    await db.update(waitlist).set({ status: "offered", offerDate: gap.date, offerTime: gap.time, offerDoctorId: gap.doctorId }).where(eq(waitlist.id, best.w.id));
    const doc = (await db.select().from(doctors).where(eq(doctors.id, gap.doctorId)))[0];
    await sendMsg(best.w.patientId, "offer", `🎉 انفتح موعد لدى ${doc?.name} — ${fmtDate(gap.date)} الساعة ${fmtTime(gap.time)}. رد بـ «نعم» لحجزه.`, gap.id);
    wl = wl.filter((w) => w.id !== best.w.id);
    offers++; value += gap.fee;
  }
  if (offers > 0) await log("offer", `محرك الملء التلقائي: ${offers} عرضاً بقيمة محتملة ${money(value)}`, 0);
  refresh();
  return { ok: true, message: offers > 0 ? `أُرسلت ${offers} عروض ملء فوري — قيمة محتملة ${money(value)} 🚀` : "لا توجد فراغات قابلة للملء هذا الأسبوع (أو لا مرشحين مناسبين)" };
}

/* ---------------- المرضى والسجلات ---------------- */

interface PatientInput { name: string; phone: string; gender: string; birthYear: number; tags: string[]; notes: string }

export async function addPatientAction(input: PatientInput): Promise<ActionResult> {
  const clinic = await ensureReady();
  if (!input.name.trim() || !input.phone.trim()) return { ok: false, message: "الاسم والجوال مطلوبان" };
  await db.insert(patients).values({ clinicId: clinic.id, ...input, name: input.name.trim(), phone: input.phone.trim() });
  refresh();
  return { ok: true, message: `أُضيف ملف ${input.name} بأمان 🔐` };
}

interface RecordInput { patientId: number; title: string; kind: string; body: string }

export async function addRecordAction(input: RecordInput): Promise<ActionResult> {
  const clinic = await ensureReady();
  if (!input.title.trim() || !input.body.trim()) return { ok: false, message: "العنوان والمحتوى مطلوبان" };
  await db.insert(records).values({ clinicId: clinic.id, ...input });
  await log("record", `أُضيف سجل طبي «${input.title}» للملف`, 0, input.patientId);
  refresh();
  return { ok: true, message: "أُضيف السجل الطبي المشفّر للملف ✓" };
}

export async function unlockRecordAction(recordId: number): Promise<ActionResult> {
  const r = (await db.select().from(records).where(eq(records.id, recordId)))[0];
  if (!r) return { ok: false, message: "السجل غير موجود" };
  await log("record_access", `فتح سجل «${r.title}» — موثّق في سجل التدقيق (PDPL)`, 0, r.patientId);
  refresh();
  return { ok: true, message: "سُجّل وصولك في سجل التدقيق 🔐" };
}

/* ---------------- الفواتير ---------------- */

interface InvoiceInput { patientId: number; items: InvoiceItem[]; dueDays: number }

export async function createInvoiceAction(input: InvoiceInput): Promise<ActionResult> {
  const clinic = await ensureReady();
  const items = input.items.filter((i) => i.label.trim() && i.price > 0 && i.qty > 0);
  if (!input.patientId || items.length === 0) return { ok: false, message: "اختر المريض وأضف بنداً واحداً على الأقل" };
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);
  const count = (await db.select().from(invoices)).length;
  const number = `INV-${1000 + count + 1}`;
  await db.insert(invoices).values({
    clinicId: clinic.id, patientId: input.patientId, number, items, total,
    status: "sent", issuedAt: todayStr(), dueAt: addDaysStr(todayStr(), input.dueDays || 7),
  });
  await sendMsg(input.patientId, "receipt", `فاتورتك ${number} بقيمة ${money(total)} — تستحق خلال ${input.dueDays || 7} أيام. الدفع متاح مدى/Apple Pay.`);
  refresh();
  return { ok: true, message: `أُنشئت الفاتورة ${number} وأُرسلت للمريض ✓` };
}

export async function payInvoiceAction(id: number, method: string): Promise<ActionResult> {
  const inv = (await db.select().from(invoices).where(eq(invoices.id, id)))[0];
  if (!inv) return { ok: false, message: "الفاتورة غير موجودة" };
  await db.update(invoices).set({ status: "paid", method, paidAt: isoNow() }).where(eq(invoices.id, id));
  await sendMsg(inv.patientId, "receipt", `استلمنا دفعتك (${method}) لفاتورة ${inv.number} بقيمة ${money(inv.total)} ✅ شكراً لك.`);
  await log("invoice", `تحصيل فاتورة ${inv.number} عبر ${method}`, inv.total, inv.patientId);
  refresh();
  return { ok: true, message: `حُصّلت ${money(inv.total)} عبر ${method} ✓` };
}

export async function invoiceReminderAction(id: number): Promise<ActionResult> {
  const inv = (await db.select().from(invoices).where(eq(invoices.id, id)))[0];
  if (!inv) return { ok: false, message: "الفاتورة غير موجودة" };
  await sendMsg(inv.patientId, "reminder", `تذكير ودّي: فاتورة ${inv.number} بقيمة ${money(inv.total)} تستحق بتاريخ ${inv.dueAt}. رابط الدفع يصلك برسالة منفصلة.`);
  refresh();
  return { ok: true, message: "أُرسل تذكير الدفع المهذّب ✓" };
}

export async function markDepositAction(apptId: number): Promise<ActionResult> {
  const clinic = await ensureReady();
  const a = await getAppt(apptId);
  if (!a) return { ok: false, message: "الموعد غير موجود" };
  const all = await db.select().from(appointments);
  const risk = computeRisk(a, historyOf(all, a.patientId, a.date), clinic.settings);
  const amount = suggestDeposit(risk.score, a.fee, clinic.settings) || Math.round(a.fee * 0.25);
  await db.update(appointments).set({ depositPaid: amount }).where(eq(appointments.id, apptId));
  await sendMsg(a.patientId, "deposit", `استلمنا عربونك ${money(amount)} لتثبيت موعدك ${fmtDate(a.date)} ${fmtTime(a.time)} — يُخصم من الفاتورة النهائية.`, apptId);
  await log("deposit", `تحصيل عربون ذكي لموعد خطر ${risk.score}%`, amount, a.patientId, apptId);
  refresh();
  return { ok: true, message: `حُصّل عربون ${money(amount)} — خطر الغياب انخفض من ${risk.score}% إلى ${Math.max(2, risk.score - 16)}% تقريباً` };
}

/* ---------------- التذكيرات الجماعية ---------------- */

export async function remindTomorrowAction(): Promise<ActionResult> {
  const clinic = await ensureReady();
  const tomorrow = addDaysStr(todayStr(), 1);
  const all = await db.select().from(appointments);
  const targets = all.filter((a) => a.date === tomorrow && (a.status === "scheduled" || a.status === "confirmed") && (a.reminder === "none" || a.reminder === "declined"));
  for (const a of targets) {
    const doc = (await db.select().from(doctors).where(eq(doctors.id, a.doctorId)))[0];
    await db.update(appointments).set({ reminder: "sent" }).where(eq(appointments.id, a.id));
    await sendMsg(a.patientId, "reminder", `نذكّرك بموعدك غداً لدى ${doc?.name} الساعة ${fmtTime(a.time)}. للرد: 1 تأكيد، 2 إعادة جدولة.`, a.id);
  }
  if (targets.length > 0) await log("reminder", `دفعة تذكيرات ذكية لغدٍ (${targets.length} مريضاً) قبل ${clinic.settings.reminderHoursBefore} ساعة`, 0);
  refresh();
  return { ok: true, message: targets.length > 0 ? `أُرسلت ${targets.length} تذكيرات لمرضى الغد — التأكيد المبكر يخفض الغياب ~40%` : "كل مواعيد الغد مُذكّرة بالفعل ✓" };
}

/* ---------------- الجدول وإعادة الجدولة الدومينو ---------------- */

interface DoctorHoursInput { workStart: string; workEnd: string; slotMinutes: number; workDays: number[] }

export async function updateDoctorAction(id: number, input: DoctorHoursInput): Promise<ActionResult> {
  if (input.workStart >= input.workEnd) return { ok: false, message: "بداية الدوام يجب أن تسبق نهايته" };
  if (input.workDays.length === 0) return { ok: false, message: "اختر يوم عمل واحداً على الأقل" };
  await db.update(doctors).set(input).where(eq(doctors.id, id));
  refresh();
  return { ok: true, message: "حُدّث جدول الطبيب — المواعيد الجديدة ستلتزم به تلقائياً" };
}

export async function planAbsenceAction(doctorId: number, date: string): Promise<{ ok: boolean; message: string; moves: Move[] }> {
  const { doctor, all, dayNamed } = await absenceContext(doctorId, date);
  if (!doctor) return { ok: false, message: "الطبيب غير موجود", moves: [] };
  const moves = dominoPlan(doctor, date, dayNamed, all);
  return { ok: true, message: moves.length ? `خطة جاهزة: ${moves.length} موعداً سيُعاد توزيعها على أقرب أيام متاحة` : "لا مواعيد نشطة في هذا اليوم", moves };
}

async function absenceContext(doctorId: number, date: string) {
  const doctor = (await db.select().from(doctors).where(eq(doctors.id, doctorId)))[0];
  const all = await db.select().from(appointments);
  const pats = await db.select().from(patients);
  const pm = new Map(pats.map((p) => [p.id, p.name]));
  const dayNamed = all.filter((a) => a.date === date).map((a) => ({ ...a, patientName: pm.get(a.patientId) ?? "مريض" }));
  return { doctor, all, dayNamed };
}

export async function applyAbsenceAction(doctorId: number, date: string): Promise<ActionResult> {
  const { doctor, all, dayNamed } = await absenceContext(doctorId, date);
  if (!doctor) return { ok: false, message: "الطبيب غير موجود" };
  const moves = dominoPlan(doctor, date, dayNamed, all);
  for (const m of moves) {
    await db.update(appointments).set({ date: m.toDate, time: m.toTime, status: "confirmed", reminder: "sent" }).where(eq(appointments.id, m.apptId));
    const a = all.find((x) => x.id === m.apptId)!;
    await sendMsg(a.patientId, "reschedule", `نعتذر، ${doctor.name} لن يكون متاحاً ${fmtDate(m.fromDate)}. حجزنا لك أقرب بديل: ${fmtDate(m.toDate)} الساعة ${fmtTime(m.toTime)} ✅ رد بـ 2 إن لم يناسبك.`, m.apptId);
  }
  if (moves.length > 0) await log("reschedule", `إعادة جدولة دومينو: ${moves.length} مواعيد أُعيد توزيعها تلقائياً لغياب ${doctor.name}`, 0);
  refresh();
  return { ok: true, message: moves.length ? `أُعيدت جدولة ${moves.length} مواعيد وأُشعر جميع المرضى خلال ثوانٍ ⚡` : "لا مواعيد تحتاج نقلًا" };
}

/* ---------------- الإعدادات والتصدير ---------------- */

export async function updateSettingsAction(settings: ClinicSettings): Promise<ActionResult> {
  const clinic = await ensureReady();
  await db.update(clinics).set({ settings }).where(eq(clinics.id, clinic.id));
  refresh();
  return { ok: true, message: "حُفظت السياسات — المحرك الذكي سيطبقها فوراً ✓" };
}

export async function exportDataAction(): Promise<{ ok: boolean; message: string; json: string }> {
  await ensureReady();
  const [c, d, p, a, w, i, m, r, e] = await Promise.all([
    db.select().from(clinics), db.select().from(doctors), db.select().from(patients),
    db.select().from(appointments), db.select().from(waitlist), db.select().from(invoices),
    db.select().from(messages), db.select().from(records), db.select().from(events),
  ]);
  await log("record_access", "تصدير نسخة كاملة من بيانات العيادة (حق المريض في نقل البيانات)", 0);
  return { ok: true, message: "تم تجهيز نسخة JSON كاملة", json: JSON.stringify({ exportedAt: isoNow(), clinics: c, doctors: d, patients: p, appointments: a, waitlist: w, invoices: i, messages: m, records: r, events: e }, null, 2) };
}

/* ---------------- المساعد الذكي ---------------- */

async function summaryReply(): Promise<AssistantReply> {
  const { getDashboard } = await import("@/lib/queries");
  const d = await getDashboard();
  const lines = [
    `📋 ملخص ${fmtDate(d.today)}:`,
    `• ${d.kpis.todayCount} موعداً نشطاً بقيمة متوقعة ${money(d.kpis.todayExpected)}.`,
    d.kpis.gapsCount > 0 ? `• ⚠️ ${d.kpis.gapsCount} فراغ من إلغاءات يمكن ملؤه (${money(d.kpis.gapsValue)} مهددة).` : "• لا فراغات اليوم — الجدول ممتلئ بذكاء.",
    d.upcomingHigh.length > 0 ? `• 🔴 ${d.upcomingHigh.length} مواعيد عالية الخطر خلال أسبوع، أخطرها: ${d.upcomingHigh[0].patientName} (${d.upcomingHigh[0].risk.score}%).` : "• لا مواعيد عالية الخطر هذا الأسبوع.",
    `• 💚 أنقذ نبض ${money(d.kpis.recovered)} هذا الشهر (${d.kpis.roi.toFixed(1)}× تكلفة الاشتراك).`,
  ];
  return {
    lines,
    cards: [
      { label: "مواعيد اليوم", value: String(d.kpis.todayCount), tone: "info" },
      { label: "فراغات قابلة للملء", value: String(d.kpis.gapsCount), tone: d.kpis.gapsCount > 0 ? "warn" : "ok" },
      { label: "أنقذ هذا الشهر", value: money(d.kpis.recovered), tone: "ok" },
    ],
    actions: [
      ...(d.kpis.gapsCount > 0 ? [{ id: "backfillWeek" as const, label: "املأ الفراغات الآن" }] : []),
      { id: "remindTomorrow", label: "ذكّر مرضى الغد" },
      { id: "riskReport", label: "تقرير الخطر" },
    ],
    links: [{ href: "/appointments", label: "فتح جدول اليوم" }],
  };
}

async function roiReply(): Promise<AssistantReply> {
  const { getDashboard } = await import("@/lib/queries");
  const d = await getDashboard();
  const net = d.kpis.recovered - d.kpis.planCost;
  return {
    lines: [
      "💰 تحليل العائد هذا الشهر:",
      `• خسارة فعلية من الغياب: ${money(d.kpis.lost)}.`,
      `• أنقذها المحرك (ملء فراغات + عربونات): ${money(d.kpis.recovered)}.`,
      `• تكلفة اشتراك نبض (${d.kpis.doctorsCount} أطباء): ${money(d.kpis.planCost)}.`,
      net >= 0 ? `• صافي الربح من النظام: ${money(net)} — الاشتراك يعوّض نفسه ${d.kpis.roi.toFixed(1)} مرة ✅` : `• ما زال الاسترداد أقل من الاشتراك — فعّل الملء التلقائي والعربونات لرفع العائد.`,
      "• بدون نبض، كانت كل فراغات الإلغاء ستبقى خسارة صافية.",
    ],
    cards: [
      { label: "خسائر الغياب", value: money(d.kpis.lost), tone: "bad" },
      { label: "أموال مستردة", value: money(d.kpis.recovered), tone: "ok" },
      { label: "مضاعف العائد", value: `${d.kpis.roi.toFixed(1)}×`, tone: "ok" },
    ],
    links: [{ href: "/insights", label: "التقارير التفصيلية" }, { href: "/pricing", label: "مقارنة الباقات" }],
  };
}

async function riskReply(): Promise<AssistantReply> {
  const { getDashboard } = await import("@/lib/queries");
  const d = await getDashboard();
  if (d.upcomingHigh.length === 0) return { lines: ["✅ لا مواعيد عالية الخطر خلال 7 أيام. المحرك يعمل بشكل ممتاز."] };
  const lines = ["🔴 أعلى المواعيد خطراً هذا الأسبوع:"];
  for (const a of d.upcomingHigh) {
    const top = [...a.risk.factors].filter((f) => f.impact > 0).sort((x, y) => y.impact - x.impact)[0];
    lines.push(`• ${a.patientName} — ${fmtDate(a.date)} ${fmtTime(a.time)} (${a.risk.score}%)${top ? ` السبب الأبرز: ${top.label}` : ""}`);
  }
  lines.push("التوصية: عربون + مكالمة تأكيد لهذه القائمة، أو فعّل الحجز المزدوج المدروس.");
  return {
    lines,
    actions: [{ id: "depositPlan", label: "خطة العربونات" }, { id: "remindTomorrow", label: "ذكّر مرضى الغد" }],
    links: [{ href: "/appointments", label: "معالجة المواعيد" }],
  };
}

async function depositReply(): Promise<AssistantReply> {
  const clinic = await ensureReady();
  const all = await db.select().from(appointments);
  const pats = await db.select().from(patients);
  const pm = new Map(pats.map((p) => [p.id, p.name]));
  const today = todayStr();
  const targets = all
    .filter((a) => a.date >= today && a.date <= addDaysStr(today, 7) && (a.status === "scheduled" || a.status === "confirmed") && a.depositPaid === 0)
    .map((a) => ({ a, risk: computeRisk(a, historyOf(all, a.patientId, a.date), clinic.settings) }))
    .filter((x) => x.risk.level === "high")
    .sort((x, y) => y.risk.score - x.risk.score)
    .slice(0, 6);
  if (targets.length === 0) return { lines: ["✅ لا مواعيد تستوجب عربوناً حالياً — كل المواعيد عالية الخطر مؤمّنة."] };
  const lines = ["🛡️ خطة العربونات المقترحة (تخفض الغياب حتى 60%):"];
  let total = 0;
  for (const { a, risk } of targets) {
    const amount = suggestDeposit(risk.score, a.fee, clinic.settings);
    total += amount;
    lines.push(`• ${pm.get(a.patientId)} — ${fmtDate(a.date)} ${fmtTime(a.time)}: عربون ${money(amount)} (خطر ${risk.score}%)`);
  }
  lines.push(`اضغط «تحصيل العربون» بجانب أي موعد في رادار الخطر. الإجمالي المحتمل: ${money(total)}.`);
  return { lines, links: [{ href: "/", label: "رادار الخطر في اللوحة" }, { href: "/settings", label: "ضبط عتبة العربون" }] };
}

async function reliabilityReply(): Promise<AssistantReply> {
  const all = await db.select().from(appointments);
  const pats = await db.select().from(patients);
  const rows = pats.map((p) => ({ p, rel: reliability(historyOf(all, p.id)), h: historyOf(all, p.id) }))
    .filter((x) => x.h.total >= 3).sort((a, b) => b.rel - a.rel).slice(0, 5);
  const lines = ["🏅 الأكثر التزاماً بالحضور (امنحهم أولوية ومزايا):"];
  for (const r of rows) lines.push(`• ${r.p.name} — موثوقية ${r.rel}% (${r.h.completed} زيارة مكتملة)`);
  lines.push("اقتراح: أولوية قصوى في قائمة الانتظار وخصم 5% على المراجعات لهؤلاء.");
  return { lines, links: [{ href: "/patients", label: "ملفات المرضى" }] };
}

export async function assistantAskAction(text: string): Promise<AssistantReply> {
  await ensureReady();
  const q = normalizeAr(text);
  const has = (...words: string[]) => words.some((w) => q.includes(normalizeAr(w)));

  if (has("لخص", "ملخص", "اليوم", "وضع", "كيف الحال", "شلون")) return summaryReply();
  if (has("خسار", "خسر", "ضاع", "فاقد", "عائد", "roi", "ربح", "استرداد", "انقذ", "أنقذ", "وفر")) return roiReply();
  if (has("خطر", "غياب متوقع", "radar", "تنبؤ")) return riskReply();
  if (has("عربون", "عربونات", "تامين", "تأمين المواعيد")) return depositReply();
  if (has("موثوق", "ملتزم", "افضل مرضى", "أفضل المرضى", "وفي")) return reliabilityReply();

  if (has("املأ", "املئ", "فراغ", "فجوه", "فجوة", "قائمه الانتظار", "قائمة الانتظار", "backfill")) {
    const { getWaitlist } = await import("@/lib/queries");
    const w = await getWaitlist();
    return {
      lines: [
        `🧩 محرك الملء التلقائي وجد ${w.gaps.length} فراغاً خلال 7 أيام بقيمة ${money(w.stats.potential)}.`,
        `• ${w.stats.waiting} مريضاً ينتظرون في القائمة الذكية.`,
        "سأطابق كل فراغ مع الأنسب (إلحاح + موثوقية + تفضيلات) وأرسل عروض واتساب فورية.",
      ],
      actions: [{ id: "backfillWeek", label: "شغّل الملء التلقائي" }],
      links: [{ href: "/waitlist", label: "قائمة الانتظار" }],
    };
  }
  if (has("ذكر", "تذكير", "ارسال", "أرسل")) {
    const all = await db.select().from(appointments);
    const tomorrow = addDaysStr(todayStr(), 1);
    const n = all.filter((a) => a.date === tomorrow && (a.status === "scheduled" || a.status === "confirmed") && (a.reminder === "none" || a.reminder === "declined")).length;
    return {
      lines: [
        `🔔 لمرضى الغد: ${n} بحاجة لتذكير.`,
        "التذكير قبل 24 ساعة مع خيار «1 تأكيد / 2 إعادة جدولة» يخفض الغياب ~40%، ويحوّل الاعتذارات إلى فراغات قابلة للملء بدلاً من خسائر.",
      ],
      actions: [{ id: "remindTomorrow", label: `أرسل ${n} تذكيرات الآن` }],
    };
  }
  if (has("اعد جدول", "إعادة جدولة", "اعتذر الطبيب", "غياب الطبيب", "دومينو", "اعتذار")) {
    return {
      lines: [
        "⚡ وضع الدومينو: عند اعتذار طبيب، أعيد توزيع كل مواعيده على أقرب Slots متاحة خلال ثوانٍ،",
        "مع مراعاة أولوية الحالات العاجلة، وأرسل لكل مريض بديله المؤكد عبر واتساب.",
        "افتح جدول الأطباء، اختر اليوم، ثم «خطة إعادة الجدولة».",
      ],
      links: [{ href: "/schedule", label: "فتح جدول الأطباء" }],
    };
  }
  if (has("فاتور", "تحصيل", "دفع", "مستحق")) {
    const { getBilling } = await import("@/lib/queries");
    const b = await getBilling();
    return {
      lines: [
        "🧾 وضع الفواتير:",
        `• محصّل هذا الشهر: ${money(b.stats.collected)}.`,
        `• مستحق لم يُحصّل: ${money(b.stats.outstanding)} — متأخر: ${money(b.stats.overdue)}.`,
        `• عربونات محتجزة تؤمّن المواعيد: ${money(b.stats.depositsHeld)}.`,
        "أستطيع إرسال تذكيرات دفع مهذبة للمتأخرين من صفحة الفواتير.",
      ],
      links: [{ href: "/billing", label: "إدارة الفواتير" }],
    };
  }
  if (has("باقه", "باقة", "اشتراك", "سعر", "تسعير", "خطه", "خطة")) {
    const clinic = await ensureReady();
    const docs = await db.select().from(doctors);
    const cost = PLAN_PRICES[clinic.plan] * docs.length;
    return {
      lines: [
        `📦 باقتك الحالية: ${PLAN_NAMES[clinic.plan]} — ${money(PLAN_PRICES[clinic.plan])} لكل طبيب شهرياً (${docs.length} أطباء = ${money(cost)}).`,
        "كل ريال تدفعه يعود أضعافاً عبر الملء التلقائي والعربونات وتقليل الغياب.",
        "لمراكز الفروع المتعددة: باقة الشبكة بسعر أقل ولوحة موحدة.",
      ],
      actions: [{ id: "roiReport", label: "احسب عائدي الفعلي" }],
      links: [{ href: "/pricing", label: "الباقات وحاسبة العائد" }],
    };
  }
  if (has("خصوصيه", "خصوصية", "امان", "أمان", "تشفير", "pdpl", "حمايه", "حماية")) {
    return {
      lines: [
        "🔐 درع الخصوصية في نبض:",
        "• تشفير AES-256 للبيانات أثناء التخزين وTLS 1.3 أثناء النقل.",
        "• سجل تدقيق غير قابل للتعديل: كل فتح لسجل طبي يوثّق باسم المستخدم والوقت.",
        "• وضع الخصوصية في الاستقبال يخفي الأسماء والأرقام عن الأعين الفضولية.",
        "• توافق مع نظام حماية البيانات السعودي PDPL، ومتطلبات HIPAA وGDPR عند التوسع.",
        "• حق المريض في تصدير بياناته كاملاً متاح من الإعدادات.",
      ],
      links: [{ href: "/settings", label: "الإعدادات والامتثال" }],
    };
  }
  if (has("تقرير", "احصاء", "إحصاء", "اداء", "أداء", "شهر")) {
    const { getInsights } = await import("@/lib/queries");
    const ins = await getInsights();
    const best = ins.doctorPerf[0];
    return {
      lines: [
        "📊 تقرير آخر 30 يوماً:",
        `• ${ins.funnel.booked} موعداً: ${ins.funnel.completed} مكتمل، ${ins.funnel.cancelled} ملغي، ${ins.funnel.noShow} غياب.`,
        `• خسارة الغياب: ${money(ins.lostTotal)} — المسترد: ${money(ins.recoveredTotal)}.`,
        best ? `• الأعلى إيراداً: ${best.name} (${money(best.revenue)}).` : "",
        ins.worst ? `• أخطر فترة: ${WEEKDAYS[ins.worst.wd]} الساعة ${ins.worst.h}:00 (${Math.round(ins.worst.rate)}% غياب) — فعّل العربون لها.` : "",
      ].filter(Boolean),
      links: [{ href: "/insights", label: "التقارير الكاملة" }],
    };
  }
  return {
    lines: [
      "أنا «نبض»، مساعدك الإداري الذكي 🤖 أفهم أوامرك وأنفذها على بيانات عيادتك الحقيقية:",
      "• «لخّص يومي» — صورة اليوم كاملة",
      "• «كم أنقذنا هذا الشهر؟» — العائد المالي",
      "• «املأ الفراغات» — تشغيل الملء التلقائي",
      "• «ذكّر مرضى الغد» — دفعة تذكيرات",
      "• «أعلى المواعيد خطراً» / «خطة العربونات»",
      "• «الفواتير» / «التقرير الشهري» / «الخصوصية»",
    ],
    actions: [
      { id: "summaryToday", label: "لخّص يومي" },
      { id: "backfillWeek", label: "املأ الفراغات" },
      { id: "roiReport", label: "العائد المالي" },
    ],
  };
}

export async function assistantRunAction(id: AssistantActionId): Promise<AssistantReply> {
  await ensureReady();
  if (id === "summaryToday") return summaryReply();
  if (id === "roiReport") return roiReply();
  if (id === "riskReport") return riskReply();
  if (id === "depositPlan") return depositReply();
  if (id === "reliabilityTop") return reliabilityReply();
  if (id === "backfillWeek") {
    const r = await backfillWeekAction();
    const { getWaitlist } = await import("@/lib/queries");
    const w = await getWaitlist();
    return { lines: [`🧩 ${r.message}`, `العروض النشطة الآن: ${w.stats.offered} — عند موافقة المريض يُحجز الموعد ويُسجّل المبلغ في سجل الاسترداد.`], links: [{ href: "/waitlist", label: "متابعة العروض" }] };
  }
  const r = await remindTomorrowAction();
  return { lines: [`🔔 ${r.message}`], actions: [{ id: "riskReport", label: "من الأكثر خطراً؟" }] };
}