"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { ApptView, getAppointments } from "@/lib/queries";
import { cancelAction, createAppointmentAction, rescheduleAction } from "@/app/actions";
import {
  CANCEL_REASONS, KINDS, computeRisk, feeFor, freeSlots, nextSlots, normalizeAr, suggestDeposit, waitScore, type Appt,
} from "@/lib/engine";
import { addDaysStr, fmtDate, fmtTime, money, nowTimeStr, relDay, todayStr } from "@/lib/format";
import { Avatar, Chip, EmptyState, Field, Icon, Modal, ReminderChip, RiskPill, RunAction, StatusChip, notify } from "@/components/ui";

type BoardData = Awaited<ReturnType<typeof getAppointments>>;
type WaitLite = BoardData["waitingLite"][number];

export default function Board({ data, initialNew }: { data: BoardData; initialNew: boolean }) {
  const router = useRouter();
  const { clinic, date, doctorId, day, weekStrip, doctors } = data;
  const today = todayStr();
  const [newOpen, setNewOpen] = useState(initialNew);
  const [cancelT, setCancelT] = useState<ApptView | null>(null);
  const [reschedT, setReschedT] = useState<ApptView | null>(null);

  const nav = (d: string, doc = doctorId) => router.push(`/appointments?date=${d}${doc ? `&doctor=${doc}` : ""}`);

  return (
    <div className="space-y-4 fade-up">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <button className="btn btn-ghost btn-xs" onClick={() => nav(addDaysStr(date, 1))} title="اليوم التالي"><Icon name="chevL" size={15} /></button>
          <button className="btn btn-ghost btn-xs" onClick={() => nav(today)}>اليوم</button>
          <button className="btn btn-ghost btn-xs" onClick={() => nav(addDaysStr(date, -1))} title="اليوم السابق"><Icon name="chevR" size={15} /></button>
        </div>
        <h2 className="font-display font-extrabold text-lg">{fmtDate(date)}</h2>
        {date === today && <Chip tone="brand">اليوم</Chip>}
        <div className="ms-auto flex items-center gap-2 flex-wrap">
          <button className={`btn btn-xs ${doctorId === 0 ? "btn-dark" : "btn-ghost"}`} onClick={() => nav(date, 0)}>كل الأطباء</button>
          {doctors.map((doc) => (
            <button key={doc.id} className={`btn btn-xs ${doctorId === doc.id ? "btn-dark" : "btn-ghost"}`} onClick={() => nav(date, doc.id)}>
              <span className="w-2 h-2 rounded-full" style={{ background: doc.color }} />
              {doc.name.replace("د. ", "")}
            </button>
          ))}
          <button className="btn btn-primary btn-xs" onClick={() => setNewOpen(true)}><Icon name="plus" size={14} /> موعد جديد</button>
        </div>
      </div>

      {/* شريط الأسبوع */}
      <div className="grid grid-cols-7 gap-2">
        {weekStrip.map((w) => (
          <button key={w.date} onClick={() => nav(w.date)} className={`card px-2 py-2.5 text-center transition hover:border-[var(--brand)] ${w.date === date ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
            <p className="text-[10px] text-[var(--muted)] font-bold">{relDay(w.date, today) === "اليوم" ? "اليوم" : fmtDate(w.date).split(" ")[0]}</p>
            <p className="num font-extrabold text-[15px] mt-0.5">{w.total}</p>
            <p className="text-[9.5px] text-[var(--muted)]">{w.date.slice(8)}/{w.date.slice(5, 7)}</p>
            {w.issues > 0 && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--bad)] mt-1" title={`${w.issues} إلغاء/غياب`} />}
          </button>
        ))}
      </div>

      {/* قائمة اليوم */}
      <div className="card">
        {day.length === 0 ? (
          <EmptyState icon="calendar" title="لا مواعيد في هذا اليوم" sub="جرّب يوماً آخر أو أضف موعداً جديداً — المحرك يقترح أوقاتاً ذكية" />
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {day.map((a) => {
              const active = a.status === "scheduled" || a.status === "confirmed";
              return (
                <div key={a.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${!active ? "opacity-75" : ""}`}>
                  <div className="w-16 shrink-0 text-center">
                    <p className="num text-[13px] font-extrabold">{fmtTime(a.time)}</p>
                    <p className="text-[9.5px] text-[var(--muted)]">{a.durationMin} د</p>
                  </div>
                  <span className="w-1 self-stretch rounded-full shrink-0" style={{ background: a.doctorColor }} />
                  <Avatar name={a.patientName} color={a.doctorColor} size={36} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-[13.5px] font-bold truncate pii">{a.patientName}</p>
                    <p className="text-[11px] text-[var(--muted)] truncate">
                      {a.doctorName} · {a.kind} · <span className="num font-semibold">{money(a.fee)}</span>
                      {a.depositPaid > 0 && <span className="text-[var(--gold)]"> · عربون {money(a.depositPaid)}</span>}
                    </p>
                    {a.status === "cancelled" && a.cancelReason && <p className="text-[10.5px] text-[var(--warn)]">السبب: {a.cancelReason}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <StatusChip status={a.status} />
                    {active && <ReminderChip reminder={a.reminder} />}
                    {active && <RiskPill risk={a.risk} compact />}
                  </div>
                  {active && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {a.reminder !== "confirmed" && <RunAction action="confirm" payload={{ id: a.id }} label="تأكيد" icon="check" />}
                      {a.reminder === "none" && <RunAction action="remind" payload={{ id: a.id }} label="تذكير" icon="bell" className="btn btn-ghost btn-xs" />}
                      <RunAction action="complete" payload={{ id: a.id }} label="إنهاء" icon="check" className="btn btn-primary btn-xs" />
                      <button className="btn btn-ghost btn-xs" title="إعادة جدولة ذكية" onClick={() => setReschedT(a)}><Icon name="refresh" size={13} /></button>
                      <RunAction action="noshow" payload={{ id: a.id }} label="غياب" icon="alert" className="btn btn-danger btn-xs" />
                      <button className="btn btn-ghost btn-xs" title="إلغاء مع اقتراح بديل فوري" onClick={() => setCancelT(a)}><Icon name="x" size={13} /></button>
                    </div>
                  )}
                  {a.status === "cancelled" && a.date >= today && (
                    <a href="/waitlist" className="btn btn-xs bg-[var(--warn-soft)] text-[var(--warn)]"><Icon name="spark" size={13} /> املأ الفراغ</a>
                  )}
                  {a.status === "no_show" && <Chip tone="bad">خسارة {money(a.fee)}</Chip>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <CancelModal target={cancelT} onClose={() => setCancelT(null)} data={data} onDone={() => router.refresh()} />
      <ReschedModal target={reschedT} onClose={() => setReschedT(null)} data={data} onDone={() => router.refresh()} />
      <NewModal open={newOpen} onClose={() => setNewOpen(false)} data={data} onDone={() => router.refresh()} />
    </div>
  );
}

/* ---------------- إلغاء مع عرض فوري ---------------- */

function CancelModal({ target, onClose, data, onDone }: { target: ApptView | null; onClose: () => void; data: BoardData; onDone: () => void }) {
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [autoOffer, setAutoOffer] = useState(true);
  const [pending, start] = useTransition();
  const today = todayStr();
  const best = useMemo(() => {
    if (!target || target.date < today) return null;
    const scored = data.waitingLite
      .map((w: WaitLite) => ({ w, ...waitScore(w, w.reliability, { date: target.date, doctorId: target.doctorId }, today) }))
      .sort((a, b) => b.score - a.score);
    return scored[0] ?? null;
  }, [target, data.waitingLite, today]);

  return (
    <Modal open={!!target} onClose={onClose} title="إلغاء الموعد — دون خسارة">
      {target && (
        <div className="space-y-4">
          <p className="text-[13px]">إلغاء موعد <b className="pii">{target.patientName}</b> — {fmtDate(target.date)} {fmtTime(target.time)}</p>
          <Field label="سبب الإلغاء (يغذي تقارير الخسائر)">
            <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
              {CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          {best && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface2)] p-3.5">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={autoOffer} onChange={(e) => setAutoOffer(e.target.checked)} />
                <span className="text-[13px] font-bold">⚡ الملء الفوري: أرسل الموعد لأفضل مرشح تلقائياً</span>
              </label>
              <div className="mt-2.5 flex items-center gap-2.5">
                <Avatar name={best.w.patientName} size={32} color="#D97706" />
                <div className="flex-1 min-w-0">
                  <p className="text-[12.5px] font-semibold pii">{best.w.patientName}</p>
                  <p className="text-[10.5px] text-[var(--muted)]">{best.reasons.slice(0, 2).join(" · ")}</p>
                </div>
                <Chip tone="warn">توافق {best.score}%</Chip>
              </div>
              <p className="text-[10.5px] text-[var(--muted)] mt-2">سيرسل واتساب فورياً — إذا وافق، تُسترد {money(target.fee)} بدلاً من ضياعها.</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={onClose}>تراجع</button>
            <button
              className="btn btn-danger"
              disabled={pending}
              onClick={() => start(async () => {
                const r = await cancelAction(target.id, reason, autoOffer);
                notify(r.message, r.ok ? "ok" : "bad");
                onClose(); onDone();
              })}
            >
              <Icon name={pending ? "refresh" : "x"} size={15} className={pending ? "spin" : ""} />
              {pending ? "جارٍ الإلغاء…" : "إلغاء الموعد"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- إعادة جدولة ذكية ---------------- */

function ReschedModal({ target, onClose, data, onDone }: { target: ApptView | null; onClose: () => void; data: BoardData; onDone: () => void }) {
  const [pending, start] = useTransition();
  const today = todayStr();
  const suggestions = useMemo(() => {
    if (!target) return [];
    const doc = data.doctors.find((d) => d.id === target.doctorId);
    if (!doc) return [];
    const busy = data.futureBusy.filter((b) => b.id !== target.id);
    const fromDate = target.date >= today ? target.date : today;
    return nextSlots(doc, busy, fromDate, 8, 14, fromDate === today ? nowTimeStr() : undefined);
  }, [target, data.doctors, data.futureBusy, today]);

  return (
    <Modal open={!!target} onClose={onClose} title="إعادة جدولة — أقرب الأوقات المتاحة">
      {target && (
        <div className="space-y-4">
          <p className="text-[13px]">موعد <b className="pii">{target.patientName}</b> لدى {target.doctorName}. المحرك رتّب أقرب البدائل المتاحة فعلياً:</p>
          {suggestions.length === 0 ? (
            <EmptyState icon="clock" title="لا Slots متاحة خلال أسبوعين" sub="وسّع ساعات عمل الطبيب من صفحة الجدول" />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {suggestions.map((s, i) => (
                <button
                  key={`${s.date}-${s.time}`}
                  className="btn btn-ghost justify-between"
                  disabled={pending}
                  onClick={() => start(async () => {
                    const r = await rescheduleAction(target.id, s.date, s.time);
                    notify(r.message, r.ok ? "ok" : "bad");
                    if (r.ok) { onClose(); onDone(); }
                  })}
                >
                  <span className="text-[12px]">{relDay(s.date, today)}{i === 0 && <Chip tone="ok" className="ms-1.5">الأقرب</Chip>}</span>
                  <span className="num font-bold text-[12.5px]">{fmtTime(s.time)}</span>
                </button>
              ))}
            </div>
          )}
          <p className="text-[11px] text-[var(--muted)] flex items-center gap-1.5"><Icon name="whatsapp" size={13} /> سيُشعر المريض بالموعد الجديد تلقائياً عبر واتساب.</p>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- موعد جديد بتنبؤ حي ---------------- */

function NewModal({ open, onClose, data, onDone }: { open: boolean; onClose: () => void; data: BoardData; onDone: () => void }) {
  const { clinic, doctors, patientsLite, futureBusy } = data;
  const today = todayStr();
  const [patientId, setPatientId] = useState(0);
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? 0);
  const [date, setDate] = useState(data.date >= today ? data.date : today);
  const [time, setTime] = useState("");
  const [kind, setKind] = useState("كشف");
  const [notes, setNotes] = useState("");
  const [collect, setCollect] = useState(true);
  const [search, setSearch] = useState("");
  const [pending, start] = useTransition();

  const doc = doctors.find((d) => d.id === doctorId) ?? doctors[0];
  const patient = patientsLite.find((p) => p.id === patientId);
  const slots = useMemo(() => {
    if (!doc) return [];
    return freeSlots(doc, date, futureBusy, undefined, date === today ? nowTimeStr() : undefined);
  }, [doc, date, futureBusy, today]);
  const fee = doc ? feeFor(doc, kind) : 0;

  const preview = useMemo(() => {
    if (!patient || !doc || !time) return null;
    const draft: Appt = {
      id: 0, clinicId: clinic.id, doctorId: doc.id, patientId: patient.id, date, time,
      durationMin: doc.slotMinutes, kind, status: "scheduled", fee, depositPaid: 0,
      reminder: "none", source: "النظام", cancelReason: null, notes, createdAt: new Date().toISOString(),
    };
    const risk = computeRisk(draft, patient.history, clinic.settings);
    return { risk, deposit: suggestDeposit(risk.score, fee, clinic.settings) };
  }, [patient, doc, time, date, kind, fee, notes, clinic]);

  const filtered = patientsLite.filter((p) => !search || normalizeAr(p.name).includes(normalizeAr(search)) || p.phone.includes(search));

  return (
    <Modal open={open} onClose={onClose} title="موعد جديد — بتنبؤ غياب لحظي" wide>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-3.5">
          <Field label="المريض">
            <input className="input mb-2" placeholder="ابحث بالاسم أو الجوال…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="select" size={5} value={patientId} onChange={(e) => setPatientId(Number(e.target.value))}>
              <option value={0} disabled>اختر المريض…</option>
              {filtered.map((p) => <option key={p.id} value={p.id}>{p.name} — موثوقية {p.reliability}%</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الطبيب">
              <select className="select" value={doctorId} onChange={(e) => { setDoctorId(Number(e.target.value)); setTime(""); }}>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.specialty})</option>)}
              </select>
            </Field>
            <Field label="نوع الزيارة">
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                {KINDS.map((k) => <option key={k}>{k}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="التاريخ">
              <input type="date" className="input num" value={date} min={today} onChange={(e) => { setDate(e.target.value); setTime(""); }} />
            </Field>
            <Field label={`الوقت (${slots.length} متاح)`}>
              <select className="select num" value={time} onChange={(e) => setTime(e.target.value)}>
                <option value="" disabled>{slots.length ? "اختر وقتاً…" : "لا أوقات متاحة"}</option>
                {slots.map((s) => <option key={s} value={s}>{fmtTime(s)}</option>)}
              </select>
            </Field>
          </div>
          <Field label="ملاحظات (اختياري)">
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="مثال: مراجعة نتائج التحاليل" />
          </Field>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface2)] p-4">
            <p className="text-xs font-bold text-[var(--muted)] mb-3 flex items-center gap-1.5"><Icon name="zap" size={14} /> التنبؤ الذكي قبل الحجز</p>
            {preview ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold">خطر الغياب المتوقع</span>
                  <RiskPill risk={preview.risk} />
                </div>
                <div className="risk-bar mt-2.5">
                  <div className="h-full rounded-full" style={{ width: `${preview.risk.score}%`, background: preview.risk.level === "high" ? "var(--bad)" : preview.risk.level === "medium" ? "var(--warn)" : "var(--ok)" }} />
                </div>
                <ul className="mt-3 space-y-1 text-[11px] text-[var(--muted)] max-h-28 overflow-y-auto">
                  {preview.risk.factors.map((f, i) => <li key={i}>• {f.label} ({f.impact > 0 ? `+${f.impact}` : f.impact})</li>)}
                </ul>
                {preview.deposit > 0 && (
                  <label className="mt-3 flex items-start gap-2.5 rounded-xl bg-[#fdf0dc] p-3 cursor-pointer">
                    <input type="checkbox" checked={collect} onChange={(e) => setCollect(e.target.checked)} className="mt-0.5" />
                    <span className="text-[12px]"><b>🛡️ عربون ذكي مقترح: {money(preview.deposit)}</b><br /><span className="text-[var(--muted)]">يخفض الغياب المتوقع ~16 نقطة ويُخصم من الفاتورة.</span></span>
                  </label>
                )}
              </>
            ) : (
              <p className="text-[12px] text-[var(--muted)] py-6 text-center">اختر المريض والوقت ليظهر التنبؤ فوراً ✨</p>
            )}
          </div>
          <div className="rounded-2xl border border-[var(--line)] p-4 flex items-center justify-between">
            <span className="text-[13px] font-semibold">رسوم الزيارة</span>
            <span className="num font-extrabold text-lg text-[var(--brand-ink)]">{money(fee)}</span>
          </div>
          <button
            className="btn btn-primary btn-lg w-full"
            disabled={pending || !patientId || !time}
            onClick={() => start(async () => {
              const r = await createAppointmentAction({ patientId, doctorId: doc.id, date, time, kind, notes, collectDeposit: collect && (preview?.deposit ?? 0) > 0 });
              notify(r.message, r.ok ? "ok" : "bad");
              if (r.ok) { onClose(); setTime(""); setPatientId(0); setNotes(""); onDone(); }
            })}
          >
            <Icon name={pending ? "refresh" : "check"} size={17} className={pending ? "spin" : ""} />
            {pending ? "جارٍ الحجز…" : "تأكيد الحجز الذكي"}
          </button>
        </div>
      </div>
    </Modal>
  );
}