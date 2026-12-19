"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { getPatients } from "@/lib/queries";
import { addPatientAction } from "@/app/actions";
import { normalizeAr } from "@/lib/engine";
import { ageOf, fmtTime, maskPhone, money, relDay } from "@/lib/format";
import { Avatar, Chip, EmptyState, Field, Icon, Modal, Ring, Stat, notify } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getPatients>>;

export default function PatientsClient({ data }: { data: Data }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("risk");
  const [addOpen, setAddOpen] = useState(false);

  const rows = useMemo(() => {
    let r = data.rows.filter((p) => !search || normalizeAr(p.name).includes(normalizeAr(search)) || p.phone.includes(search) || p.tags.some((t) => normalizeAr(t).includes(normalizeAr(search))));
    r = [...r].sort((a, b) => {
      if (sort === "risk") return a.reliability - b.reliability;
      if (sort === "loyal") return b.reliability - a.reliability;
      if (sort === "balance") return b.balance - a.balance;
      return a.name.localeCompare(b.name, "ar");
    });
    return r;
  }, [data.rows, search, sort]);

  const risky = data.rows.filter((p) => p.reliability < 50).length;
  const owed = data.rows.reduce((s, p) => s + p.balance, 0);

  return (
    <div className="space-y-4 fade-up">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat icon="users" tone="brand" label="إجمالي الملفات المؤمنة" value={String(data.rows.length)} sub="مشفّرة AES-256 · وصول موثّق" />
        <Stat icon="alert" tone="warn" label="يحتاجون متابعة التزام" value={String(risky)} sub="موثوقية أقل من 50% — مرشحون للعربون" />
        <Stat icon="wallet" tone="bad" label="أرصدة مستحقة على المرضى" value={money(owed)} sub="حصّلها من صفحة الفواتير" />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52 max-w-md">
          <Icon name="search" size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--muted)]" />
          <input className="input !ps-9" placeholder="ابحث بالاسم، الجوال، أو الوسم…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="select !w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="risk">الأقل التزاماً أولاً</option>
          <option value="loyal">الأكثر التزاماً أولاً</option>
          <option value="balance">الأعلى رصيداً مستحقاً</option>
          <option value="name">الاسم أبجدياً</option>
        </select>
        <button className="btn btn-primary ms-auto" onClick={() => setAddOpen(true)}><Icon name="plus" size={15} /> مريض جديد</button>
      </div>

      <div className="card table-wrap">
        {rows.length === 0 ? (
          <EmptyState icon="users" title="لا نتائج مطابقة" sub="جرّب بحثاً مختلفاً أو أضف مريضاً جديداً" />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>المريض</th><th>الوسوم</th><th>الزيارات</th><th>الموثوقية</th><th>الرصيد</th><th>الموعد القادم</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={p.name} size={34} color={p.reliability < 50 ? "#E11D48" : p.reliability > 80 ? "#16A34A" : "#0E8F7E"} />
                      <div>
                        <p className="font-bold text-[13px] pii">{p.name}</p>
                        <p className="text-[10.5px] text-[var(--muted)] num pii">{maskPhone(p.phone, false)} · {ageOf(p.birthYear)} سنة</p>
                      </div>
                    </div>
                  </td>
                  <td><div className="flex gap-1 flex-wrap">{p.tags.length ? p.tags.map((t) => <Chip key={t} tone={t === "VIP" ? "gold" : "info"}>{t}</Chip>) : <span className="text-[var(--muted)] text-[11px]">—</span>}</div></td>
                  <td>
                    <span className="num font-bold">{p.history.completed}</span>
                    {p.history.noShows > 0 && <Chip tone="bad" className="ms-1.5">{p.history.noShows} غياب</Chip>}
                  </td>
                  <td><Ring value={p.reliability} size={40} stroke={4.5} color={p.reliability < 50 ? "var(--bad)" : p.reliability > 80 ? "var(--ok)" : "var(--warn)"} /></td>
                  <td>{p.balance > 0 ? <span className="num font-bold text-[var(--bad)]">{money(p.balance)}</span> : <span className="text-[var(--muted)] text-[11px]">مسدد ✓</span>}</td>
                  <td>
                    {p.next ? (
                      <div className="text-[11.5px]">
                        <p className="font-semibold">{relDay(p.next.date)} · <span className="num">{fmtTime(p.next.time)}</span></p>
                        <p className="text-[var(--muted)]">{p.next.doctorName}</p>
                      </div>
                    ) : <span className="text-[var(--muted)] text-[11px]">لا موعد</span>}
                  </td>
                  <td><Link href={`/patients/${p.id}`} className="btn btn-ghost btn-xs">الملف <Icon name="chevL" size={12} /></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <AddPatientModal open={addOpen} onClose={() => setAddOpen(false)} onDone={() => router.refresh()} />
    </div>
  );
}

function AddPatientModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [gender, setGender] = useState("ذكر");
  const [birthYear, setBirthYear] = useState(1990);
  const [tags, setTags] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, start] = useTransition();
  return (
    <Modal open={open} onClose={onClose} title="ملف مريض جديد — يُنشأ مشفّراً">
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="الاسم الكامل"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: سعود الحربي" /></Field>
          <Field label="رقم الجوال"><input className="input num" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الجنس">
            <select className="select" value={gender} onChange={(e) => setGender(e.target.value)}><option>ذكر</option><option>أنثى</option></select>
          </Field>
          <Field label="سنة الميلاد"><input type="number" className="input num" value={birthYear} onChange={(e) => setBirthYear(Number(e.target.value))} /></Field>
        </div>
        <Field label="وسوم (افصل بفاصلة)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="سكري، VIP…" /></Field>
        <Field label="ملاحظات سرية"><textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="حساسية أدوية، تفضيلات…" /></Field>
        <p className="text-[10.5px] text-[var(--muted)] flex items-center gap-1.5"><Icon name="lock" size={12} /> بإنشاء الملف أنت تقرّ بأن معالجة البيانات تتم وفق سياسة الخصوصية وبموافقة المريض.</p>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={pending} onClick={() => start(async () => {
            const r = await addPatientAction({ name, phone, gender, birthYear, tags: tags.split(",").map((t) => t.trim()).filter(Boolean), notes });
            notify(r.message, r.ok ? "ok" : "bad");
            if (r.ok) { onClose(); setName(""); setPhone(""); setTags(""); setNotes(""); onDone(); }
          })}>
            <Icon name={pending ? "refresh" : "shield"} size={15} className={pending ? "spin" : ""} /> إنشاء الملف الآمن
          </button>
        </div>
      </div>
    </Modal>
  );
}