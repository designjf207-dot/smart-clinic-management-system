"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { RecordRow } from "@/lib/engine";
import { addRecordAction, unlockRecordAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";
import { Chip, EmptyState, Field, Icon, Modal, SectionHead, notify } from "@/components/ui";

const KIND_TONE: Record<string, string> = { "تشخيص": "info", "وصفة": "violet", "تحاليل": "warn", "أشعة": "brand", "ملاحظة": "muted" };

export default function SecureRecords({ patientId, records }: { patientId: number; records: RecordRow[] }) {
  const router = useRouter();
  const [unlocked, setUnlocked] = useState<Set<number>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("تشخيص");
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  const [adding, startAdd] = useTransition();

  return (
    <div className="card card-pad">
      <SectionHead title="السجل الطبي الآمن" sub="كل فتح يوثّق في سجل التدقيق">
        <button className="btn btn-soft btn-xs" onClick={() => setAddOpen(true)}><Icon name="plus" size={13} /> سجل</button>
      </SectionHead>
      {records.length === 0 ? (
        <EmptyState icon="lock" title="لا سجلات طبية" sub="أضف تشخيصاً أو وصفة أو نتائج تحاليل" />
      ) : (
        <div className="space-y-3">
          {records.map((r) => {
            const open = unlocked.has(r.id);
            return (
              <div key={r.id} className="rounded-xl border border-[var(--line)] overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2.5 bg-[var(--surface2)]">
                  <Icon name={open ? "file" : "lock"} size={14} className={open ? "text-[var(--brand-ink)]" : "text-[var(--muted)]"} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-bold truncate">{r.title}</p>
                    <p className="text-[10px] text-[var(--muted)]">{r.author} · {timeAgo(r.createdAt)}</p>
                  </div>
                  <Chip tone={KIND_TONE[r.kind] ?? "muted"}>{r.kind}</Chip>
                </div>
                {open ? (
                  <div className="p-3 text-[12px] leading-relaxed whitespace-pre-line fade-up">{r.body}</div>
                ) : (
                  <button
                    className="w-full px-3 py-3 text-[11.5px] font-bold text-[var(--brand-ink)] bg-[var(--brand-soft)]/40 hover:bg-[var(--brand-soft)] transition flex items-center justify-center gap-2"
                    disabled={pending}
                    onClick={() => start(async () => {
                      const res = await unlockRecordAction(r.id);
                      notify(res.message, "ok");
                      setUnlocked((prev) => new Set(prev).add(r.id));
                      router.refresh();
                    })}
                  >
                    <Icon name={pending ? "refresh" : "eye"} size={14} className={pending ? "spin" : ""} />
                    فتح السجل (سيُسجَّل وصولك)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="إضافة سجل طبي مشفّر">
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="العنوان"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: تشخيص حساسية موسمية" /></Field>
            <Field label="النوع">
              <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                {["تشخيص", "وصفة", "تحاليل", "أشعة", "ملاحظة"].map((k) => <option key={k}>{k}</option>)}
              </select>
            </Field>
          </div>
          <Field label="المحتوى الطبي"><textarea className="textarea" value={body} onChange={(e) => setBody(e.target.value)} placeholder="التفاصيل الطبية…" /></Field>
          <div className="flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setAddOpen(false)}>إلغاء</button>
            <button className="btn btn-primary" disabled={adding} onClick={() => startAdd(async () => {
              const r = await addRecordAction({ patientId, title, kind, body });
              notify(r.message, r.ok ? "ok" : "bad");
              if (r.ok) { setAddOpen(false); setTitle(""); setBody(""); router.refresh(); }
            })}>
              <Icon name={adding ? "refresh" : "lock"} size={15} className={adding ? "spin" : ""} /> حفظ مشفّراً
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}