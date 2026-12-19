"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { getWaitlist } from "@/lib/queries";
import { addWaitlistAction } from "@/app/actions";
import { diffDays, fmtDate, fmtTime, money, relDay, todayStr, WEEKDAYS_SHORT } from "@/lib/format";
import { Avatar, Chip, EmptyState, Field, Icon, Modal, RunAction, SectionHead, Stat, notify } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getWaitlist>>;

const URGENCY: Record<string, { label: string; tone: string }> = {
  urgent: { label: "عاجل 🔥", tone: "bad" },
  soon: { label: "قريب", tone: "warn" },
  flexible: { label: "مرن", tone: "muted" },
};
const DAY_ORDER = [6, 0, 1, 2, 3, 4];

export default function WaitlistClient({ data }: { data: Data }) {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const today = todayStr();

  return (
    <div className="space-y-5 fade-up">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat icon="users" tone="info" label="ينتظرون موعداً" value={String(data.stats.waiting)} sub="يُطابقون تلقائياً مع أي فراغ" />
        <Stat icon="spark" tone="warn" label="عروض نشطة الآن" value={String(data.stats.offered)} sub="بانتظار رد المريض" />
        <Stat icon="alert" tone="bad" label="فراغات مهددة (7 أيام)" value={money(data.stats.potential)} sub={`${data.gaps.length} فراغ من إلغاءات`} />
        <Stat icon="zap" tone="ok" label="استُرد هذا الشهر" value={money(data.stats.recoveredMonth)} sub="أموال كانت ستضيع هدراً" />
      </div>

      <div className="card card-pad bg-gradient-to-l from-[var(--brand-soft)]/60 to-transparent flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-56">
          <h2 className="section-title">⚡ محرك الملء التلقائي</h2>
          <p className="text-xs text-[var(--muted)] mt-1">يطابق كل فراغ إلغاء مع الأنسب من القائمة (إلحاح + موثوقية + تفضيلات + عدالة الانتظار) ويرسل عرض واتساب فورياً.</p>
        </div>
        <RunAction action="backfillWeek" label="شغّل الملء لكل الفراغات" icon="spark" className="btn btn-primary btn-lg" busyLabel="جارٍ المطابقة والإرسال…" />
        <button className="btn btn-ghost" onClick={() => setAddOpen(true)}><Icon name="plus" size={15} /> إضافة للقائمة</button>
      </div>

      {data.offered.length > 0 && (
        <div className="card card-pad !border-[var(--warn)]/40">
          <SectionHead title="📨 عروض مُرسلة — بانتظار الرد" sub="عند الموافقة يُحجز الموعد ويُسجّل المبلغ مسترداً" />
          <div className="grid md:grid-cols-2 gap-3">
            {data.offered.map((w) => (
              <div key={w.id} className="rounded-xl border border-[var(--warn)]/40 bg-[var(--warn-soft)]/50 p-4">
                <div className="flex items-center gap-2.5">
                  <Avatar name={w.patientName} color="#D97706" size={36} />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[13px] pii">{w.patientName}</p>
                    <p className="text-[11px] text-[var(--muted)]">{w.offerDate && relDay(w.offerDate, today)} · <span className="num">{w.offerTime && fmtTime(w.offerTime)}</span> · {w.offerDoctorName}</p>
                  </div>
                  <Chip tone="warn">عرض نشط</Chip>
                </div>
                <div className="flex gap-2 mt-3">
                  <RunAction action="acceptOffer" payload={{ waitId: w.id }} label="وافق — ثبّت الموعد" icon="check" className="btn btn-primary btn-xs flex-1" />
                  <RunAction action="declineOffer" payload={{ waitId: w.id }} label="اعتذر" icon="x" className="btn btn-ghost btn-xs" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="xl:col-span-3 space-y-4">
          <SectionHead title="الفراغات القابلة للملء" sub="مواعيد أُلغيت خلال 7 أيام — كل فراغ مع أفضل مرشحيه" />
          {data.gaps.length === 0 ? (
            <div className="card"><EmptyState icon="shield" title="لا فراغات حالياً 🎉" sub="عند إلغاء أي موعد سيظهر هنا مع مرشحي الملء فوراً" /></div>
          ) : data.gaps.map((g) => (
            <div key={g.appt.id} className="card card-pad">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="w-1.5 h-10 rounded-full" style={{ background: g.doctorColor }} />
                <div className="flex-1 min-w-44">
                  <p className="font-bold text-[13.5px]">{relDay(g.appt.date, today)} · <span className="num">{fmtTime(g.appt.time)}</span> — {g.doctorName}</p>
                  <p className="text-[11px] text-[var(--muted)]">ألغاه: <span className="pii line-through">{g.oldPatientName}</span> · السبب: {g.appt.cancelReason ?? "—"}</p>
                </div>
                <Chip tone="bad">مهدد: {money(g.appt.fee)}</Chip>
              </div>
              <hr className="divider" />
              {g.matches.length === 0 ? (
                <p className="text-[11.5px] text-[var(--muted)]">لا مرشحين في القائمة — أضف مرضى ينتظرون موعداً.</p>
              ) : (
                <div className="space-y-2.5">
                  {g.matches.map((m, i) => (
                    <div key={m.wait.id} className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-[10px] font-black text-[var(--muted)] w-4">{i + 1}</span>
                      <Avatar name={m.wait.patientName} size={30} color="#0E8F7E" />
                      <div className="flex-1 min-w-36">
                        <p className="text-[12.5px] font-semibold pii">{m.wait.patientName} <span className="chip chip-muted !text-[9.5px] ms-1">{URGENCY[m.wait.urgency].label}</span></p>
                        <p className="text-[10px] text-[var(--muted)]">{m.reasons.slice(0, 3).join(" · ")}</p>
                      </div>
                      <Chip tone={m.score >= 60 ? "ok" : "warn"}>توافق {m.score}%</Chip>
                      <RunAction action="offerSlot" payload={{ apptId: g.appt.id, waitId: m.wait.id }} label="أرسل العرض" icon="send" className="btn btn-soft btn-xs" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="xl:col-span-2">
          <div className="card card-pad">
            <SectionHead title="قائمة الانتظار" sub={`${data.waiting.length} مريضاً · مرتبون حسب الأولوية عند كل فراغ`} />
            {data.waiting.length === 0 ? <EmptyState icon="inbox" title="القائمة فارغة" /> : (
              <div className="space-y-3">
                {data.waiting.map((w) => (
                  <div key={w.id} className="rounded-xl border border-[var(--line)] p-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={w.patientName} size={32} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[12.5px] font-bold pii">{w.patientName}</p>
                        <p className="text-[10.5px] text-[var(--muted)]">
                          {w.doctorId ? data.doctors.find((d) => d.id === w.doctorId)?.name : "أي طبيب متاح"} · ينتظر {diffDays(w.createdAt.slice(0, 10), today)} يوم · موثوقية {w.reliability}%
                        </p>
                      </div>
                      <Chip tone={URGENCY[w.urgency].tone}>{URGENCY[w.urgency].label}</Chip>
                    </div>
                    {w.note && <p className="text-[11px] text-[var(--muted)] mt-2 bg-[var(--surface2)] rounded-lg px-2.5 py-1.5">“{w.note}”</p>}
                    <div className="flex gap-1 mt-2 flex-wrap">
                      {DAY_ORDER.filter((d) => w.days.includes(d)).map((d) => <span key={d} className="chip chip-muted !text-[9.5px]">{WEEKDAYS_SHORT[d]}</span>)}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {data.booked.length > 0 && (
              <>
                <hr className="divider" />
                <p className="text-[10.5px] text-[var(--muted)] font-bold mb-2">حُجزوا سابقاً عبر المحرك ✓</p>
                {data.booked.map((w) => <p key={w.id} className="text-[11.5px] pii py-0.5">• {w.patientName}</p>)}
              </>
            )}
          </div>
        </div>
      </div>

      <AddWaitModal open={addOpen} onClose={() => setAddOpen(false)} data={data} onDone={() => router.refresh()} />
    </div>
  );
}

function AddWaitModal({ open, onClose, data, onDone }: { open: boolean; onClose: () => void; data: Data; onDone: () => void }) {
  const [patientId, setPatientId] = useState(0);
  const [doctorId, setDoctorId] = useState(0);
  const [urgency, setUrgency] = useState("soon");
  const [days, setDays] = useState<number[]>([...DAY_ORDER]);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  const toggleDay = (d: number) => setDays((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);

  return (
    <Modal open={open} onClose={onClose} title="إضافة لقائمة الانتظار الذكية">
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="المريض">
            <select className="select" value={patientId} onChange={(e) => setPatientId(Number(e.target.value))}>
              <option value={0} disabled>اختر…</option>
              {data.patientsLite.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="الطبيب المفضل">
            <select className="select" value={doctorId} onChange={(e) => setDoctorId(Number(e.target.value))}>
              <option value={0}>أي طبيب متاح</option>
              {data.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="درجة الإلحاح">
          <div className="flex gap-2">
            {Object.entries(URGENCY).map(([k, v]) => (
              <button key={k} className={`btn btn-xs ${urgency === k ? "btn-dark" : "btn-ghost"}`} onClick={() => setUrgency(k)}>{v.label}</button>
            ))}
          </div>
        </Field>
        <Field label="الأيام المناسبة">
          <div className="flex gap-1.5 flex-wrap">
            {DAY_ORDER.map((d) => (
              <button key={d} className={`btn btn-xs ${days.includes(d) ? "btn-soft" : "btn-ghost"}`} onClick={() => toggleDay(d)}>{WEEKDAYS_SHORT[d]}</button>
            ))}
          </div>
        </Field>
        <Field label="ملاحظة"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: يفضل مساءً، ألم مستمر…" /></Field>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={pending || !patientId} onClick={() => start(async () => {
            const r = await addWaitlistAction({ patientId, doctorId, urgency, days, note });
            notify(r.message, r.ok ? "ok" : "bad");
            if (r.ok) { onClose(); setPatientId(0); setNote(""); onDone(); }
          })}>
            <Icon name={pending ? "refresh" : "spark"} size={15} className={pending ? "spin" : ""} /> إضافة ذكية
          </button>
        </div>
      </div>
    </Modal>
  );
}