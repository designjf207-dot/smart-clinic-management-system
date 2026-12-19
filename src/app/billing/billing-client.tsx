"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { getBilling } from "@/lib/queries";
import { createInvoiceAction, payInvoiceAction } from "@/app/actions";
import { PAY_METHODS, SERVICES, normalizeAr } from "@/lib/engine";
import type { InvoiceItem } from "@/db/schema";
import { fmtDateShort, money, relDay, todayStr } from "@/lib/format";
import { Chip, EmptyState, Field, Icon, Modal, RunAction, SectionHead, Stat, notify } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getBilling>>;
type Row = Data["rows"][number];

export default function BillingClient({ data }: { data: Data }) {
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [payT, setPayT] = useState<Row | null>(null);
  const today = todayStr();

  const rows = useMemo(() => data.rows.filter((r) => {
    const overdue = r.status === "overdue" || (r.status === "sent" && r.dueAt < today);
    if (filter === "paid" && r.status !== "paid") return false;
    if (filter === "sent" && (r.status !== "sent" || overdue)) return false;
    if (filter === "overdue" && !overdue) return false;
    if (search && !normalizeAr(r.patientName).includes(normalizeAr(search)) && !r.number.includes(search)) return false;
    return true;
  }), [data.rows, filter, search, today]);

  return (
    <div className="space-y-4 fade-up">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat icon="wallet" tone="ok" label="محصّل هذا الشهر" value={money(data.stats.collected)} sub={`${data.stats.paidCount} فاتورة مدفوعة إجمالاً`} />
        <Stat icon="clock" tone="warn" label="مستحق لم يُحصّل" value={money(data.stats.outstanding)} sub="أرسل تذكيرات دفع بنقرة" />
        <Stat icon="alert" tone="bad" label="متأخر عن الاستحقاق" value={money(data.stats.overdue)} sub="تذكير مهذب + رابط دفع" />
        <Stat icon="shield" tone="gold" label="عربونات تؤمّن المواعيد" value={money(data.stats.depositsHeld)} sub={`${data.deposits.length} موعداً قادماً مؤمّناً`} />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-48 max-w-sm">
          <Icon name="search" size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--muted)]" />
          <input className="input !ps-9" placeholder="ابحث برقم الفاتورة أو المريض…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {[["all", "الكل"], ["sent", "مستحقة"], ["overdue", "متأخرة"], ["paid", "مدفوعة"]].map(([k, l]) => (
          <button key={k} className={`btn btn-xs ${filter === k ? "btn-dark" : "btn-ghost"}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
        <button className="btn btn-primary ms-auto" onClick={() => setNewOpen(true)}><Icon name="plus" size={15} /> فاتورة جديدة</button>
      </div>

      <div className="card table-wrap">
        {rows.length === 0 ? <EmptyState icon="wallet" title="لا فواتير مطابقة" /> : (
          <table className="tbl">
            <thead><tr><th>الرقم</th><th>المريض</th><th>الإصدار</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {rows.slice(0, 40).map((r) => {
                const overdue = r.status === "overdue" || (r.status === "sent" && r.dueAt < today);
                return (
                  <tr key={r.id}>
                    <td className="num font-bold">{r.number}</td>
                    <td className="pii font-semibold">{r.patientName}</td>
                    <td className="text-[11.5px] num">{fmtDateShort(r.issuedAt)}</td>
                    <td className="text-[11.5px] num">
                      {fmtDateShort(r.dueAt)}
                      {overdue && <Chip tone="bad" className="ms-1.5">+{r.overdueDays} يوم</Chip>}
                    </td>
                    <td className="num font-extrabold">{money(r.total)}</td>
                    <td>
                      {r.status === "paid" ? <Chip tone="ok">مدفوعة · {r.method}</Chip> : overdue ? <Chip tone="bad">متأخرة</Chip> : <Chip tone="warn">مستحقة</Chip>}
                    </td>
                    <td>
                      {r.status !== "paid" && (
                        <div className="flex gap-1.5">
                          <button className="btn btn-primary btn-xs" onClick={() => setPayT(r)}><Icon name="wallet" size={12} /> تحصيل</button>
                          <RunAction action="invoiceReminder" payload={{ id: r.id }} label="تذكير" icon="bell" className="btn btn-ghost btn-xs" />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {data.deposits.length > 0 && (
        <div className="card card-pad">
          <SectionHead title="🛡️ مواعيد مؤمّنة بعربون" sub="العربون يُخصم تلقائياً من الفاتورة النهائية عند الإنهاء" />
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data.deposits.map((d) => (
              <div key={d.id} className="rounded-xl border border-[var(--line)] bg-[#fdf0dc]/40 p-3 flex items-center gap-2.5">
                <Icon name="shield" size={16} className="text-[var(--gold)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold pii">{d.patientName}</p>
                  <p className="text-[10.5px] text-[var(--muted)]">{relDay(d.date, today)} · {d.doctorName}</p>
                </div>
                <span className="num font-extrabold text-[var(--gold)] text-[13px]">{money(d.depositPaid)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <PayModal target={payT} onClose={() => setPayT(null)} onDone={() => router.refresh()} />
      <NewInvoiceModal open={newOpen} onClose={() => setNewOpen(false)} data={data} onDone={() => router.refresh()} />
    </div>
  );
}

function PayModal({ target, onClose, onDone }: { target: Row | null; onClose: () => void; onDone: () => void }) {
  const [method, setMethod] = useState(PAY_METHODS[0]);
  const [pending, start] = useTransition();
  return (
    <Modal open={!!target} onClose={onClose} title="تحصيل الفاتورة">
      {target && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[var(--surface2)] border border-[var(--line)] p-4 text-center">
            <p className="text-xs text-[var(--muted)]">{target.number} · <span className="pii">{target.patientName}</span></p>
            <p className="num font-black text-3xl text-[var(--brand-ink)] mt-1">{money(target.total)}</p>
          </div>
          <Field label="طريقة الدفع">
            <div className="grid grid-cols-3 gap-2">
              {PAY_METHODS.map((m) => (
                <button key={m} className={`btn btn-xs justify-center ${method === m ? "btn-dark" : "btn-ghost"}`} onClick={() => setMethod(m)}>{m}</button>
              ))}
            </div>
          </Field>
          <button className="btn btn-primary btn-lg w-full" disabled={pending} onClick={() => start(async () => {
            const r = await payInvoiceAction(target.id, method);
            notify(r.message, r.ok ? "ok" : "bad");
            if (r.ok) { onClose(); onDone(); }
          })}>
            <Icon name={pending ? "refresh" : "check"} size={16} className={pending ? "spin" : ""} /> تأكيد التحصيل وإرسال الإيصال
          </button>
        </div>
      )}
    </Modal>
  );
}

function NewInvoiceModal({ open, onClose, data, onDone }: { open: boolean; onClose: () => void; data: Data; onDone: () => void }) {
  const [patientId, setPatientId] = useState(0);
  const [items, setItems] = useState<InvoiceItem[]>([{ label: "كشف عام", qty: 1, price: 250 }]);
  const [dueDays, setDueDays] = useState(7);
  const [pending, start] = useTransition();
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);

  const setItem = (idx: number, patch: Partial<InvoiceItem>) => setItems((prev) => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));

  return (
    <Modal open={open} onClose={onClose} title="فاتورة جديدة — تُرسل للمريض فوراً" wide>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="المريض">
            <select className="select" value={patientId} onChange={(e) => setPatientId(Number(e.target.value))}>
              <option value={0} disabled>اختر…</option>
              {data.patientsLite.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="مهلة السداد (أيام)"><input type="number" className="input num" value={dueDays} min={1} onChange={(e) => setDueDays(Number(e.target.value))} /></Field>
        </div>
        <div>
          <label className="label">البنود</label>
          <div className="space-y-2">
            {items.map((it, i) => (
              <div key={i} className="flex gap-2 items-center">
                <select className="select flex-1" value={SERVICES.some((s) => s.label === it.label) ? it.label : ""} onChange={(e) => {
                  const s = SERVICES.find((x) => x.label === e.target.value);
                  if (s) setItem(i, { label: s.label, price: s.price });
                }}>
                  <option value="" disabled>بند مخصص</option>
                  {SERVICES.map((s) => <option key={s.label} value={s.label}>{s.label}</option>)}
                </select>
                <input className="input !w-28" value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} placeholder="البند" />
                <input type="number" className="input !w-16 num" value={it.qty} min={1} onChange={(e) => setItem(i, { qty: Number(e.target.value) })} title="الكمية" />
                <input type="number" className="input !w-24 num" value={it.price} min={0} onChange={(e) => setItem(i, { price: Number(e.target.value) })} title="السعر" />
                <button className="btn btn-ghost btn-xs" onClick={() => setItems((prev) => prev.filter((_, x) => x !== i))} disabled={items.length === 1}><Icon name="x" size={13} /></button>
              </div>
            ))}
          </div>
          <button className="btn btn-ghost btn-xs mt-2" onClick={() => setItems((prev) => [...prev, { label: "", qty: 1, price: 0 }])}><Icon name="plus" size={13} /> بند إضافي</button>
        </div>
        <div className="rounded-xl bg-[var(--brand-soft)] p-4 flex items-center justify-between">
          <span className="font-bold text-[13px]">الإجمالي</span>
          <span className="num font-black text-2xl text-[var(--brand-ink)]">{money(total)}</span>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={pending || !patientId || total <= 0} onClick={() => start(async () => {
            const r = await createInvoiceAction({ patientId, items, dueDays });
            notify(r.message, r.ok ? "ok" : "bad");
            if (r.ok) { onClose(); setPatientId(0); setItems([{ label: "كشف عام", qty: 1, price: 250 }]); onDone(); }
          })}>
            <Icon name={pending ? "refresh" : "send"} size={15} className={pending ? "spin" : ""} /> إصدار وإرسال
          </button>
        </div>
      </div>
    </Modal>
  );
}