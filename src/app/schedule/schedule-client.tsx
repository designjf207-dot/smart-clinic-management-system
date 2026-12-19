"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { getSchedule } from "@/lib/queries";
import { applyAbsenceAction, planAbsenceAction, updateDoctorAction } from "@/app/actions";
import type { Move } from "@/lib/engine";
import { addDaysStr, fmtDate, fmtDateShort, fmtTime, toMin, todayStr, WEEKDAYS, WEEKDAYS_SHORT, weekdayOf } from "@/lib/format";
import { Chip, EmptyState, Field, Icon, SectionHead, notify } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getSchedule>>;

const STATUS_COLOR: Record<string, string> = {
  scheduled: "var(--info)", confirmed: "var(--ok)", completed: "var(--brand)", cancelled: "var(--warn)", no_show: "var(--bad)",
};
const DAY_ORDER = [6, 0, 1, 2, 3, 4];

export default function ScheduleClient({ data, doctorId }: { data: Data; doctorId: number }) {
  const router = useRouter();
  const today = todayStr();
  const doc = data.doctors.find((d) => d.id === doctorId) ?? data.doctors[0];
  const [absenceDate, setAbsenceDate] = useState(today);
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [planning, startPlan] = useTransition();
  const [applying, startApply] = useTransition();

  const [workStart, setWorkStart] = useState(doc?.workStart ?? "09:00");
  const [workEnd, setWorkEnd] = useState(doc?.workEnd ?? "17:00");
  const [slotMinutes, setSlotMinutes] = useState(doc?.slotMinutes ?? 30);
  const [workDays, setWorkDays] = useState<number[]>(doc?.workDays ?? [6, 0, 1, 2, 3, 4]);
  const [saving, startSave] = useTransition();

  const nav = (week: string, d = doc?.id ?? 0) => router.push(`/schedule?week=${week}&doctor=${d}`);
  const switchDoc = (id: number) => {
    const nd = data.doctors.find((x) => x.id === id);
    if (nd) { setWorkStart(nd.workStart); setWorkEnd(nd.workEnd); setSlotMinutes(nd.slotMinutes); setWorkDays(nd.workDays); }
    setMoves(null);
    nav(data.weekStart, id);
  };

  if (!doc) {
    return <div className="card"><EmptyState icon="users" title="لا أطباء مسجلون" sub="أضف أطباء لتفعيل الجدولة الذكية" /></div>;
  }

  const hours = Array.from({ length: 13 }, (_, i) => i + 8); // 8..20
  const mine = data.appts.filter((a) => a.doctorId === doc.id);

  return (
    <div className="space-y-5 fade-up">
      <div className="flex flex-wrap items-center gap-2.5">
        {data.doctors.map((d) => (
          <button key={d.id} className={`btn ${d.id === doc?.id ? "btn-dark" : "btn-ghost"}`} onClick={() => switchDoc(d.id)}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
            {d.name}
            <span className="text-[10px] opacity-70">{d.specialty}</span>
          </button>
        ))}
        <div className="ms-auto flex items-center gap-1.5">
          <button className="btn btn-ghost btn-xs" onClick={() => nav(addDaysStr(data.weekStart, 7))}><Icon name="chevL" size={14} /></button>
          <button className="btn btn-ghost btn-xs" onClick={() => nav(today)}>هذا الأسبوع</button>
          <button className="btn btn-ghost btn-xs" onClick={() => nav(addDaysStr(data.weekStart, -7))}><Icon name="chevR" size={14} /></button>
        </div>
      </div>

      {/* الشبكة الأسبوعية */}
      <div className="card card-pad overflow-x-auto">
        <SectionHead title={`أسبوع ${fmtDateShort(data.days[0])} — ${fmtDateShort(data.days[5])}`} sub={`${mine.filter((a) => a.status === "scheduled" || a.status === "confirmed").length} موعداً نشطاً لهذا الطبيب`}>
          <div className="flex gap-2.5 text-[10px] text-[var(--muted)] flex-wrap">
            {Object.entries({ scheduled: "مجدول", confirmed: "مؤكد", completed: "مكتمل", cancelled: "ملغي", no_show: "غياب" }).map(([k, l]) => (
              <span key={k} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: STATUS_COLOR[k] }} /> {l}</span>
            ))}
          </div>
        </SectionHead>
        <div className="min-w-[760px]">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: "56px repeat(6, 1fr)" }}>
            <span />
            {data.days.map((d) => (
              <div key={d} className={`text-center rounded-xl py-2 ${d === today ? "bg-[var(--brand-soft)]" : "bg-[var(--surface2)]"}`}>
                <p className="text-[11px] font-extrabold">{WEEKDAYS[weekdayOf(d)]}</p>
                <p className="text-[10px] text-[var(--muted)] num">{fmtDateShort(d)}</p>
                {!doc?.workDays.includes(weekdayOf(d)) && <p className="text-[9px] text-[var(--warn)] font-bold">إجازة</p>}
              </div>
            ))}
            {hours.map((h) => (
              <div key={h} className="contents">
                <span className="text-[10px] text-[var(--muted)] font-bold num flex items-start justify-end pe-1 pt-1">{h > 12 ? h - 12 : h}{h < 12 ? "ص" : "م"}</span>
                {data.days.map((d) => {
                  const cell = mine.filter((a) => a.date === d && Math.floor(toMin(a.time) / 60) === h);
                  const inHours = doc && doc.workDays.includes(weekdayOf(d)) && h >= Math.floor(toMin(doc.workStart) / 60) && h < Math.ceil(toMin(doc.workEnd) / 60);
                  return (
                    <div key={d} className={`rounded-lg min-h-[42px] p-1 space-y-1 ${inHours ? "bg-white border border-[var(--line)]" : "bg-[var(--surface2)]/70"}`}>
                      {cell.map((a) => (
                        <div key={a.id} className="rounded-md px-1.5 py-1 text-[9.5px] leading-tight border-s-2" style={{ borderColor: STATUS_COLOR[a.status], background: `color-mix(in srgb, ${STATUS_COLOR[a.status]} 9%, white)` }} title={`${a.patientName} — ${fmtTime(a.time)} — ${a.kind}`}>
                          <span className="num font-bold">{fmtTime(a.time)}</span>
                          <span className="block truncate pii font-semibold">{a.patientName.split(" ")[0]}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* ساعات العمل */}
        <div className="card card-pad">
          <SectionHead title="ساعات العمل وقواعد الجدولة" sub="المحرك يمنع أي حجز خارج هذه القواعد تلقائياً" />
          <div className="grid grid-cols-3 gap-3">
            <Field label="بداية الدوام"><input type="time" className="input num" value={workStart} onChange={(e) => setWorkStart(e.target.value)} /></Field>
            <Field label="نهاية الدوام"><input type="time" className="input num" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} /></Field>
            <Field label="مدة الموعد">
              <select className="select num" value={slotMinutes} onChange={(e) => setSlotMinutes(Number(e.target.value))}>
                {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} دقيقة</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-3">
            <label className="label">أيام العمل</label>
            <div className="flex gap-1.5 flex-wrap">
              {DAY_ORDER.map((d) => (
                <button key={d} className={`btn btn-xs ${workDays.includes(d) ? "btn-soft" : "btn-ghost"}`} onClick={() => setWorkDays((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d])}>
                  {WEEKDAYS_SHORT[d]}
                </button>
              ))}
              <span className="chip chip-muted">الجمعة إجازة افتراضية</span>
            </div>
          </div>
          <button className="btn btn-primary mt-4" disabled={saving} onClick={() => startSave(async () => {
            const r = await updateDoctorAction(doc.id, { workStart, workEnd, slotMinutes, workDays });
            notify(r.message, r.ok ? "ok" : "bad");
            router.refresh();
          })}>
            <Icon name={saving ? "refresh" : "check"} size={15} className={saving ? "spin" : ""} /> حفظ القواعد
          </button>
        </div>

        {/* وضع الدومينو */}
        <div className="card card-pad !border-[var(--violet)]/30">
          <SectionHead title="⚡ وضع الدومينو — اعتذار طبيب" sub="أعد توزيع يوم كامل من المواعيد خلال ثوانٍ، مع إشعار كل مريض بديله" />
          <div className="flex items-end gap-3 flex-wrap">
            <Field label="يوم الغياب">
              <input type="date" className="input num" value={absenceDate} min={today} onChange={(e) => { setAbsenceDate(e.target.value); setMoves(null); }} />
            </Field>
            <button className="btn btn-dark" disabled={planning} onClick={() => startPlan(async () => {
              const r = await planAbsenceAction(doc.id, absenceDate);
              setMoves(r.moves);
              notify(r.message, r.ok ? "ok" : "bad");
            })}>
              <Icon name={planning ? "refresh" : "zap"} size={15} className={planning ? "spin" : ""} /> معاينة الخطة
            </button>
          </div>
          {moves && (
            <div className="mt-4 fade-up">
              {moves.length === 0 ? (
                <p className="text-[12px] text-[var(--muted)]">لا مواعيد نشطة في هذا اليوم — لا حاجة لأي نقل ✓</p>
              ) : (
                <>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {moves.map((m) => (
                      <div key={m.apptId} className="flex items-center gap-2 text-[11.5px] rounded-lg bg-[var(--violet-soft)]/50 px-3 py-2 flex-wrap">
                        <span className="font-bold pii">{m.patientName}</span>
                        <span className="text-[var(--muted)]">{fmtDateShort(m.fromDate)} {fmtTime(m.fromTime)}</span>
                        <Icon name="chevL" size={12} className="text-[var(--violet)]" />
                        <span className="font-bold text-[var(--violet)]">{fmtDateShort(m.toDate)} {fmtTime(m.toTime)}</span>
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-primary mt-3 w-full" disabled={applying} onClick={() => startApply(async () => {
                    const r = await applyAbsenceAction(doc.id, absenceDate);
                    notify(r.message, r.ok ? "ok" : "bad");
                    setMoves(null);
                    router.refresh();
                  })}>
                    <Icon name={applying ? "refresh" : "send"} size={15} className={applying ? "spin" : ""} />
                    تطبيق الخطة وإشعار {moves.length} مرضى فوراً
                  </button>
                </>
              )}
            </div>
          )}
          <p className="text-[10.5px] text-[var(--muted)] mt-3 flex items-center gap-1.5">
            <Icon name="shield" size={12} /> الخطة تحترم ساعات العمل، تتجنب التعارض، وتنقل الحالات بنفس مدة الموعد.
          </p>
        </div>
      </div>
    </div>
  );
}