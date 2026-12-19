/* بذر بيانات واقعية لمجمع نبض الطبي — يعمل مرة واحدة عند أول تشغيل */
import { db } from "@/db";
import {
  clinics, doctors, patients, appointments, waitlist, invoices, messages, records, events,
  DEFAULT_SETTINGS,
} from "@/db/schema";
import type { InvoiceItem } from "@/db/schema";
import { addDaysStr, todayStr, toHHMM, toMin, weekdayOf } from "./format";
import { feeFor } from "./engine";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES: { name: string; gender: string }[] = [
  { name: "أحمد الغامدي", gender: "ذكر" }, { name: "نورة السبيعي", gender: "أنثى" },
  { name: "محمد العنزي", gender: "ذكر" }, { name: "سارة المطيري", gender: "أنثى" },
  { name: "عبدالله الشهري", gender: "ذكر" }, { name: "ريم الدوسري", gender: "أنثى" },
  { name: "تركي الحربي", gender: "ذكر" }, { name: "لطيفة الزهراني", gender: "أنثى" },
  { name: "سلطان البقمي", gender: "ذكر" }, { name: "منى العتيبي", gender: "أنثى" },
  { name: "ناصر السهلي", gender: "ذكر" }, { name: "هند الشمري", gender: "أنثى" },
  { name: "بندر المالكي", gender: "ذكر" }, { name: "أمل الجهني", gender: "أنثى" },
  { name: "راكان العمري", gender: "ذكر" }, { name: "دانة الصاعدي", gender: "أنثى" },
  { name: "مشعل الحازمي", gender: "ذكر" }, { name: "شهد السلمي", gender: "أنثى" },
  { name: "يزيد الثبيتي", gender: "ذكر" }, { name: "رنا الخالدي", gender: "أنثى" },
  { name: "سامي الرويلي", gender: "ذكر" }, { name: "غلا الحارثي", gender: "أنثى" },
  { name: "فارس القرني", gender: "ذكر" }, { name: "جواهر الرشيدي", gender: "أنثى" },
  { name: "خالد باوزير", gender: "ذكر" }, { name: "ليان السلمي", gender: "أنثى" },
];

const TAG_POOL = ["سكري", "ضغط", "ربو", "حساسية", "VIP", "متابعة تقويم", "حمل", "مريض جديد"];
const REASONS = ["اعتذار المريض", "ظرف عائلي", "تعارض مع العمل", "مرض مفاجئ", "حجز لدى طبيب آخر"];

export async function seed(): Promise<void> {
  const rnd = mulberry32(20260214);
  const ri = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const chance = (p: number) => rnd() < p;
  const today = todayStr();
  const iso = (date: string, h = 10) => `${date}T${String(h).padStart(2, "0")}:15:00.000Z`;

  const [clinic] = await db.insert(clinics).values({
    name: "مجمع نبض الطبي", city: "الرياض", plan: "growth", settings: DEFAULT_SETTINGS,
  }).returning();

  const docs = await db.insert(doctors).values([
    { clinicId: clinic.id, name: "د. سارة الحربي", specialty: "جلدية", color: "#0E8F7E", fee: 300, slotMinutes: 30, workStart: "09:00", workEnd: "17:00", workDays: [6, 0, 1, 2, 3, 4] },
    { clinicId: clinic.id, name: "د. خالد العتيبي", specialty: "أسنان", color: "#7C3AED", fee: 450, slotMinutes: 45, workStart: "10:00", workEnd: "18:00", workDays: [6, 0, 1, 2, 3, 4] },
    { clinicId: clinic.id, name: "د. نورة القحطاني", specialty: "باطنية", color: "#0284C7", fee: 250, slotMinutes: 30, workStart: "08:00", workEnd: "16:00", workDays: [6, 0, 1, 2, 3, 4] },
    { clinicId: clinic.id, name: "د. فهد الشمري", specialty: "أطفال", color: "#F59E0B", fee: 200, slotMinutes: 20, workStart: "12:00", workEnd: "20:00", workDays: [0, 1, 2, 3, 4] },
  ]).returning();

  const prone = new Set([2, 7, 13, 19]);
  const pats = await db.insert(patients).values(
    NAMES.map((n, i) => ({
      clinicId: clinic.id,
      name: n.name,
      gender: n.gender,
      phone: `05${ri(0, 5)}${String(ri(1000000, 9999999))}`,
      birthYear: ri(1958, 2018),
      tags: i % 4 === 0 ? [TAG_POOL[i % TAG_POOL.length]] : i % 7 === 0 ? ["VIP", TAG_POOL[(i + 2) % TAG_POOL.length]] : [],
      notes: "",
      createdAt: iso(addDaysStr(today, -ri(20, 320))),
    }))
  ).returning();

  type ApptInsert = typeof appointments.$inferInsert;
  const apptRows: ApptInsert[] = [];
  const used = new Set<string>();

  const push = (doc: (typeof docs)[number], date: string, time: string, pIdx: number, status: string, opts: Partial<ApptInsert> = {}) => {
    const key = `${doc.id}|${date}|${time}`;
    if (used.has(key)) return;
    used.add(key);
    const kind = opts.kind ?? (chance(0.55) ? "كشف" : chance(0.65) ? "مراجعة" : "إجراء");
    const fee = feeFor(doc, kind);
    const lead = ri(1, 21);
    apptRows.push({
      clinicId: clinic.id, doctorId: doc.id, patientId: pats[pIdx].id,
      date, time, durationMin: doc.slotMinutes, kind, status, fee,
      source: pick(["هاتف", "واتساب", "حضوري", "الموقع"]),
      createdAt: iso(addDaysStr(date, -lead), ri(9, 18)),
      ...opts,
    });
  };

  const randTime = (doc: (typeof docs)[number]) => {
    const start = toMin(doc.workStart);
    const end = toMin(doc.workEnd) - doc.slotMinutes;
    const steps = Math.floor((end - start) / doc.slotMinutes);
    return toHHMM(start + ri(0, steps) * doc.slotMinutes);
  };

  /* الماضي: 42 يوماً من السجل الواقعي */
  for (let off = -42; off <= -1; off++) {
    const date = addDaysStr(today, off);
    const wd = weekdayOf(date);
    if (wd === 5) continue;
    for (const doc of docs) {
      if (!doc.workDays.includes(wd)) continue;
      const n = ri(3, 6);
      for (let i = 0; i < n; i++) {
        const pIdx = ri(0, 25);
        const time = randTime(doc);
        const hour = Math.floor(toMin(time) / 60);
        let pNoShow = prone.has(pIdx) ? 0.3 : 0.07;
        if (hour >= 17) pNoShow += 0.07;
        if (wd === 4) pNoShow += 0.04;
        const roll = rnd();
        if (roll < pNoShow) {
          push(doc, date, time, pIdx, "no_show", { reminder: pick(["sent", "sent", "declined", "none"]) });
        } else if (roll < pNoShow + 0.12) {
          push(doc, date, time, pIdx, "cancelled", { cancelReason: pick(REASONS), reminder: "sent" });
        } else {
          push(doc, date, time, pIdx, "completed", { reminder: chance(0.7) ? "confirmed" : "sent" });
        }
      }
    }
  }

  /* اليوم */
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const todayWd = weekdayOf(today);
  for (const doc of docs) {
    if (!doc.workDays.includes(todayWd)) continue;
    const n = ri(4, 6);
    for (let i = 0; i < n; i++) {
      const pIdx = ri(0, 25);
      const time = randTime(doc);
      if (toMin(time) < nowMin) {
        push(doc, today, time, pIdx, chance(0.86) ? "completed" : "no_show", { reminder: "confirmed" });
      } else {
        const confirmed = chance(0.55);
        push(doc, today, time, pIdx, confirmed ? "confirmed" : "scheduled", {
          reminder: confirmed ? "confirmed" : pick(["sent", "none"]),
        });
      }
    }
  }
  /* فراغان قابلان للملء اليوم + موعد عالي الخطر مساءً */
  const forceGap = (docIdx: number, times: string[], pIdx: number, reason: string) => {
    for (const t of times) {
      const key = `${docs[docIdx].id}|${today}|${t}`;
      if (!used.has(key)) { push(docs[docIdx], today, t, pIdx, "cancelled", { cancelReason: reason, reminder: "sent" }); return; }
    }
  };
  if (docs[1].workDays.includes(todayWd)) forceGap(1, ["11:30", "15:00", "16:30"], 4, "اعتذار المريض");
  if (docs[2].workDays.includes(todayWd)) forceGap(2, ["10:30", "13:00", "14:30"], 9, "ظرف عائلي");
  if (docs[3].workDays.includes(todayWd)) {
    for (const t of ["18:40", "19:00", "19:20"]) {
      const key = `${docs[3].id}|${today}|${t}`;
      if (!used.has(key)) { push(docs[3], today, t, 7, "scheduled", { reminder: "none", kind: "كشف" }); break; }
    }
  }

  /* المستقبل: 14 يوماً */
  for (let off = 1; off <= 14; off++) {
    const date = addDaysStr(today, off);
    const wd = weekdayOf(date);
    if (wd === 5) continue;
    for (const doc of docs) {
      if (!doc.workDays.includes(wd)) continue;
      const n = ri(2, 4);
      for (let i = 0; i < n; i++) {
        const pIdx = ri(0, 25);
        const time = randTime(doc);
        const confirmed = chance(0.3);
        const reminder = confirmed ? "confirmed" : pick(["sent", "none", "none", "declined"]);
        const kind = chance(0.6) ? "كشف" : chance(0.6) ? "مراجعة" : "إجراء";
        const fee = feeFor(doc, kind);
        const deposit = prone.has(pIdx) && chance(0.5) ? Math.ceil((fee * 0.3) / 5) * 5 : 0;
        push(doc, date, time, pIdx, confirmed ? "confirmed" : "scheduled", {
          kind, reminder, depositPaid: deposit, createdAt: iso(addDaysStr(today, -ri(0, 9))),
        });
      }
    }
  }

  const allAppts = await db.insert(appointments).values(apptRows).returning();

  /* قائمة الانتظار الذكية */
  await db.insert(waitlist).values([
    { clinicId: clinic.id, patientId: pats[3].id, doctorId: docs[1].id, urgency: "urgent", days: [6, 0, 1, 2, 3, 4], note: "ألم ضرس مستمر — يفضل أقرب موعد", createdAt: iso(addDaysStr(today, -2)) },
    { clinicId: clinic.id, patientId: pats[6].id, doctorId: docs[0].id, urgency: "soon", days: [0, 1, 2], note: "متابعة جلسة ليزر", createdAt: iso(addDaysStr(today, -4)) },
    { clinicId: clinic.id, patientId: pats[11].id, doctorId: null, urgency: "flexible", days: [6, 0, 1, 2, 3, 4], note: "فحص دوري — أي طبيب متاح", createdAt: iso(addDaysStr(today, -6)) },
    { clinicId: clinic.id, patientId: pats[15].id, doctorId: docs[3].id, urgency: "urgent", days: [0, 1, 2, 3, 4], note: "طفلها حرارته مرتفعة منذ يومين", createdAt: iso(addDaysStr(today, -1)) },
    { clinicId: clinic.id, patientId: pats[20].id, doctorId: docs[2].id, urgency: "soon", days: [1, 2, 3], note: "مراجعة ضغط — مساءً أفضل", createdAt: iso(addDaysStr(today, -8)) },
    { clinicId: clinic.id, patientId: pats[23].id, doctorId: null, urgency: "flexible", days: [6, 0], note: "استشارة تغذية", createdAt: iso(addDaysStr(today, -10)) },
    { clinicId: clinic.id, patientId: pats[25].id, doctorId: docs[0].id, urgency: "soon", days: [2, 3, 4], note: "", status: "booked", createdAt: iso(addDaysStr(today, -12)) },
  ]);

  /* الفواتير */
  const completed = allAppts.filter((a) => a.status === "completed");
  const invRows: (typeof invoices.$inferInsert)[] = [];
  let invN = 1000;
  completed.forEach((a, i) => {
    if (i % 2 === 1) return;
    const doc = docs.find((d) => d.id === a.doctorId)!;
    const items: InvoiceItem[] = [{ label: `${a.kind} — ${doc.specialty}`, qty: 1, price: a.fee }];
    let total = a.fee;
    if (a.depositPaid > 0) { items.push({ label: "عربون مدفوع مسبقاً", qty: 1, price: -a.depositPaid }); total -= a.depositPaid; }
    const roll = rnd();
    const overdue = roll > 0.93;
    const paid = roll <= 0.78;
    const issuedAt = overdue ? addDaysStr(today, -ri(15, 30)) : a.date;
    invRows.push({
      clinicId: clinic.id, patientId: a.patientId, appointmentId: a.id,
      number: `INV-${invN++}`, items, total,
      status: paid ? "paid" : overdue ? "overdue" : "sent",
      method: paid ? pick(["مدى", "نقد", "تأمين طبي", "Apple Pay", "تحويل بنكي"]) : null,
      issuedAt, dueAt: addDaysStr(issuedAt, 7),
      paidAt: paid ? iso(addDaysStr(issuedAt, ri(0, 2)), 14) : null,
    });
  });
  await db.insert(invoices).values(invRows);

  /* الرسائل الصادرة */
  const msgRows: (typeof messages.$inferInsert)[] = [];
  for (const a of allAppts) {
    if (a.date < today || a.date > addDaysStr(today, 3)) continue;
    if (a.reminder === "none") continue;
    const doc = docs.find((d) => d.id === a.doctorId)!;
    msgRows.push({
      clinicId: clinic.id, patientId: a.patientId, appointmentId: a.id, channel: "whatsapp", kind: "reminder",
      body: `مرحباً ${pats.find((p) => p.id === a.patientId)!.name.split(" ")[0]} 👋 نذكّرك بموعدك لدى ${doc.name} يوم ${a.date} الساعة ${a.time}. للرد: 1 تأكيد، 2 إعادة جدولة.`,
      status: a.reminder === "confirmed" ? "replied" : a.reminder === "declined" ? "read" : "delivered",
      createdAt: iso(addDaysStr(a.date, -1), 9),
    });
  }
  await db.insert(messages).values(msgRows.slice(0, 60));

  /* السجلات الطبية */
  const recRows: (typeof records.$inferInsert)[] = [];
  const recSamples = [
    { kind: "تشخيص", title: "التهاب جلد تماسي", body: "احمرار وحكة بالساعد الأيمن منذ 5 أيام. التشخيص: التهاب جلد تماسي. الخطة: كريم كورتيكوستيرويد موضعي مرتين يومياً لمدة أسبوع، وتجنب المهيجات." },
    { kind: "وصفة", title: "وصفة رقم RX-2214", body: "أموكسيسيلين 500mg — كل 8 ساعات لمدة 7 أيام.\nباراسيتامول 500mg — عند اللزوم (بحد أقصى 4 جرعات يومياً)." },
    { kind: "تحاليل", title: "تحاليل سكر تراكمي HbA1c", body: "النتيجة: 7.2% (المعدل الطبيعي < 5.7%). التوصية: ضبط الجرعة ومراجعة بعد 3 أشهر مع فحص وظائف الكلى." },
    { kind: "أشعة", title: "أشعة بانوراما للأسنان", body: "تسوس عميق بالضرس السفلي الأيسر يلامس العصب. التوصية: علاج عصب وتلبيسة. لا توجد أكياس أو خراجات." },
    { kind: "ملاحظة", title: "ملاحظة تمريض", body: "المريض يتحسس من البنسلين — أُضيف تنبيه دائم للملف. يفضل مواعيد صباحية حسب طلبه." },
  ];
  [0, 1, 3, 5, 8, 11, 14, 18, 21, 24].forEach((pIdx, i) => {
    const s = recSamples[i % recSamples.length];
    recRows.push({ clinicId: clinic.id, patientId: pats[pIdx].id, ...s, author: docs[i % docs.length].name, createdAt: iso(addDaysStr(today, -ri(3, 60))) });
  });
  await db.insert(records).values(recRows);

  /* سجل النبض: استرداد الأموال والأحداث */
  const evRows: (typeof events.$inferInsert)[] = [];
  const recFees = [200, 250, 300, 300, 450, 250, 450, 300, 200];
  const dom = Number(today.slice(8, 10));
  const maxBackInMonth = Math.max(2, Math.min(27, dom - 1));
  recFees.forEach((fee, i) => {
    evRows.push({
      clinicId: clinic.id, kind: "recovery", amount: fee, patientId: pats[ri(0, 25)].id,
      note: `ملء تلقائي لفراغ إلغاء لدى ${docs[i % docs.length].name} من قائمة الانتظار`,
      createdAt: iso(addDaysStr(today, -ri(1, i < 7 ? maxBackInMonth : 27)), ri(11, 17)),
    });
  });
  evRows.push(
    { clinicId: clinic.id, kind: "deposit", amount: 135, patientId: pats[7].id, note: "تحصيل عربون ذكي لموعد عالي الخطر", createdAt: iso(addDaysStr(today, -3), 12) },
    { clinicId: clinic.id, kind: "deposit", amount: 90, patientId: pats[13].id, note: "تحصيل عربون ذكي لموعد عالي الخطر", createdAt: iso(addDaysStr(today, -6), 15) },
    { clinicId: clinic.id, kind: "reminder", amount: 0, note: "دفعة تذكيرات واتساب تلقائية (14 مريضاً) — أكد 9 منهم", createdAt: iso(addDaysStr(today, -1), 9) },
    { clinicId: clinic.id, kind: "reminder", amount: 0, note: "دفعة تذكيرات واتساب تلقائية (11 مريضاً) — أكد 7 منهم", createdAt: iso(addDaysStr(today, -4), 9) },
    { clinicId: clinic.id, kind: "reschedule", amount: 0, note: "إعادة جدولة دومينو: 4 مواعيد أُعيد توزيعها خلال 38 ثانية", createdAt: iso(addDaysStr(today, -9), 13) },
    { clinicId: clinic.id, kind: "record_access", amount: 0, patientId: pats[3].id, note: "فتح سجل طبي — موثّق في سجل التدقيق", createdAt: iso(addDaysStr(today, -2), 11) },
    { clinicId: clinic.id, kind: "invoice", amount: 450, patientId: pats[5].id, note: "تحصيل فاتورة INV-1042 عبر مدى", createdAt: iso(addDaysStr(today, -2), 16) },
  );
  await db.insert(events).values(evRows);
}