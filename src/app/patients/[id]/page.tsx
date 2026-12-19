import Link from "next/link";
import { notFound } from "next/navigation";
import { getPatient } from "@/lib/queries";
import { ageOf, fmtDate, fmtTime, money, relDay, timeAgo } from "@/lib/format";
import { Avatar, Chip, EmptyState, Icon, Ring, SectionHead, StatusChip } from "@/components/ui";
import SecureRecords from "./secure";

export const dynamic = "force-dynamic";

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getPatient(Number(id));
  if (!data) notFound();
  const { patient: p } = data;
  const upcoming = data.appts.filter((a) => a.status === "scheduled" || a.status === "confirmed").sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <div className="space-y-5 fade-up">
      <Link href="/patients" className="btn btn-ghost btn-xs"><Icon name="chevR" size={13} /> كل المرضى</Link>

      <div className="card card-pad">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={p.name} size={64} color={data.reliability < 50 ? "#E11D48" : "#0E8F7E"} />
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-xl pii">{p.name}</h2>
            <p className="text-xs text-[var(--muted)] num pii">{p.phone} · {p.gender} · {ageOf(p.birthYear)} سنة</p>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              {p.tags.map((t) => <Chip key={t} tone={t === "VIP" ? "gold" : "info"}>{t}</Chip>)}
              {data.history.noShows >= 2 && <Chip tone="bad">نمط غياب متكرر</Chip>}
              {data.reliability >= 85 && <Chip tone="ok">مريض وفيّ 🏅</Chip>}
            </div>
          </div>
          <div className="ms-auto flex items-center gap-6 flex-wrap">
            <div className="text-center">
              <Ring value={data.reliability} size={62} stroke={6} color={data.reliability < 50 ? "var(--bad)" : data.reliability > 80 ? "var(--ok)" : "var(--warn)"} />
              <p className="text-[10px] text-[var(--muted)] mt-1 font-bold">درجة الموثوقية</p>
            </div>
            <div className="text-center">
              <p className="num font-extrabold text-xl">{data.history.completed}</p>
              <p className="text-[10px] text-[var(--muted)] font-bold">زيارة مكتملة</p>
            </div>
            <div className="text-center">
              <p className="num font-extrabold text-xl text-[var(--ok)]">{money(data.totalPaid)}</p>
              <p className="text-[10px] text-[var(--muted)] font-bold">إجمالي المدفوع</p>
            </div>
            <div className="text-center">
              <p className={`num font-extrabold text-xl ${data.balance > 0 ? "text-[var(--bad)]" : ""}`}>{money(data.balance)}</p>
              <p className="text-[10px] text-[var(--muted)] font-bold">رصيد مستحق</p>
            </div>
          </div>
        </div>
        {upcoming && (
          <div className="mt-4 rounded-xl bg-[var(--brand-soft)] p-3.5 flex flex-wrap items-center gap-3 text-[12.5px]">
            <Icon name="calendar" size={16} className="text-[var(--brand-ink)]" />
            <span>القادم: <b>{relDay(upcoming.date)}</b> الساعة <b className="num">{fmtTime(upcoming.time)}</b> لدى {upcoming.doctorName}</span>
            <span className="chip chip-brand num">خطر الغياب {upcoming.risk.score}%</span>
            {upcoming.depositPaid > 0 && <span className="chip chip-gold">مؤمّن بعربون {money(upcoming.depositPaid)}</span>}
          </div>
        )}
        {p.notes && <p className="mt-3 text-[12px] text-[var(--muted)] bg-[var(--surface2)] rounded-xl p-3"><b>ملاحظات سرية:</b> {p.notes}</p>}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="card card-pad xl:col-span-2">
          <SectionHead title="سجل الزيارات" sub={`${data.appts.length} موعداً عبر التاريخ`} />
          {data.appts.length === 0 ? <EmptyState icon="calendar" title="لا زيارات بعد" /> : (
            <div className="divide-y divide-[var(--line)]">
              {data.appts.slice(0, 14).map((a) => (
                <div key={a.id} className="flex items-center gap-3 py-2.5 flex-wrap">
                  <span className="w-1 h-8 rounded-full" style={{ background: a.doctorColor }} />
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="text-[12.5px] font-semibold">{fmtDate(a.date)} · <span className="num">{fmtTime(a.time)}</span></p>
                    <p className="text-[11px] text-[var(--muted)]">{a.doctorName} · {a.kind}</p>
                  </div>
                  <StatusChip status={a.status} />
                  <span className="num text-[12px] font-bold">{money(a.fee)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-5">
          <SecureRecords patientId={p.id} records={data.records} />
          <div className="card card-pad">
            <SectionHead title="سجل التدقيق 🔐" sub="كل وصول لبيانات هذا المريض" />
            {data.audit.length === 0 ? <p className="text-xs text-[var(--muted)]">لا أحداث بعد</p> : (
              <div className="space-y-2.5">
                {data.audit.map((e) => (
                  <div key={e.id} className="text-[11px] flex gap-2">
                    <Icon name="lock" size={12} className="text-[var(--muted)] mt-0.5 shrink-0" />
                    <div><p>{e.note}</p><p className="text-[var(--muted)] text-[10px]">{timeAgo(e.createdAt)}</p></div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="card card-pad">
          <SectionHead title="الفواتير" sub={`${data.invoices.length} فاتورة`} />
          {data.invoices.length === 0 ? <EmptyState icon="wallet" title="لا فواتير" /> : (
            <table className="tbl">
              <thead><tr><th>الرقم</th><th>التاريخ</th><th>المبلغ</th><th>الحالة</th></tr></thead>
              <tbody>
                {data.invoices.slice(0, 8).map((i) => (
                  <tr key={i.id}>
                    <td className="num font-bold">{i.number}</td>
                    <td className="text-[11.5px]">{i.issuedAt}</td>
                    <td className="num font-bold">{money(i.total)}</td>
                    <td>{i.status === "paid" ? <Chip tone="ok">مدفوعة · {i.method}</Chip> : i.status === "overdue" ? <Chip tone="bad">متأخرة</Chip> : <Chip tone="warn">مستحقة</Chip>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card card-pad">
          <SectionHead title="المراسلات الصادرة" sub="واتساب / SMS — موثّقة" />
          {data.messages.length === 0 ? <EmptyState icon="whatsapp" title="لا رسائل" /> : (
            <div className="space-y-3">
              {data.messages.slice(0, 6).map((m) => (
                <div key={m.id} className="rounded-xl bg-[var(--surface2)] border border-[var(--line)] p-3">
                  <div className="flex items-center gap-2 text-[10px] text-[var(--muted)] mb-1">
                    <Icon name="whatsapp" size={12} className="text-[var(--ok)]" />
                    <span>{m.kind === "reminder" ? "تذكير" : m.kind === "offer" ? "عرض ملء" : m.kind === "receipt" ? "فاتورة" : m.kind === "reschedule" ? "إعادة جدولة" : m.kind === "deposit" ? "عربون" : "تأكيد"}</span>
                    <span className="ms-auto">{timeAgo(m.createdAt)}</span>
                    <Chip tone={m.status === "replied" ? "ok" : "muted"}>{m.status === "replied" ? "ردّ المريض" : m.status === "read" ? "مقروءة" : "مُسلّمة"}</Chip>
                  </div>
                  <p className="text-[11.5px] leading-relaxed">{m.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}