"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { getSettingsPage } from "@/lib/queries";
import { exportDataAction, updateSettingsAction } from "@/app/actions";
import type { ClinicSettings } from "@/db/schema";
import { num, todayStr } from "@/lib/format";
import { Icon, SectionHead, Toggle, notify, usePrivacy } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getSettingsPage>>;

const TOGGLES: { key: keyof ClinicSettings; title: string; desc: string }[] = [
  { key: "remindersEnabled", title: "التذكيرات التلقائية", desc: "واتساب قبل الموعد مع خيار «1 تأكيد / 2 إعادة جدولة» — يخفض الغياب ~40%" },
  { key: "whatsappEnabled", title: "قناة واتساب (بدل SMS)", desc: "قراءة الرسائل والردود ترفع دقة تنبؤ الغياب" },
  { key: "autoBackfill", title: "الملء الفوري عند الإلغاء", desc: "أي إلغاء يتحول فوراً لعرض على أنسب مريض بالانتظار — صفر خسارة" },
  { key: "autoInvoice", title: "فوترة تلقائية عند الإنهاء", desc: "إنهاء الزيارة يصدر الفاتورة ويرسلها للمريض لحظياً" },
  { key: "overbookHighRisk", title: "حجز مزدوج مدروس", desc: "يسمح بتداخل موعد إضافي في الفترات عالية الخطر لتعويض الغياب المتوقع" },
];

export default function SettingsClient({ data }: { data: Data }) {
  const router = useRouter();
  const { privacy, toggle } = usePrivacy();
  const [s, setS] = useState<ClinicSettings>(data.clinic.settings);
  const [saving, startSave] = useTransition();
  const [exporting, startExport] = useTransition();

  const set = <K extends keyof ClinicSettings>(k: K, v: ClinicSettings[K]) => setS((prev) => ({ ...prev, [k]: v }));

  return (
    <div className="space-y-5 fade-up max-w-5xl">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card card-pad">
          <SectionHead title="⚙️ سياسات المحرك الذكي" sub="تُطبق فوراً على كل تنبؤ وعرض وتذكير" />
          <div className="space-y-4">
            {TOGGLES.map((t) => (
              <div key={t.key} className="flex items-start gap-3">
                <Toggle checked={Boolean(s[t.key])} onChange={(v) => set(t.key, v as ClinicSettings[typeof t.key])} />
                <div className="flex-1">
                  <p className="text-[13px] font-bold">{t.title}</p>
                  <p className="text-[11px] text-[var(--muted)]">{t.desc}</p>
                </div>
              </div>
            ))}
            <hr className="divider" />
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>توقيت التذكير قبل الموعد</span></div>
              <div className="flex gap-2">
                {[6, 12, 24, 48].map((h) => (
                  <button key={h} className={`btn btn-xs ${s.reminderHoursBefore === h ? "btn-dark" : "btn-ghost"}`} onClick={() => set("reminderHoursBefore", h)}>{h} ساعة</button>
                ))}
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>عتبة الخطر التي تستوجب عربوناً</span><span className="num text-[var(--bad)]">{s.depositRiskThreshold}%</span></div>
              <input type="range" min={30} max={80} value={s.depositRiskThreshold} onChange={(e) => set("depositRiskThreshold", Number(e.target.value))} />
              <p className="text-[10.5px] text-[var(--muted)]">كل موعد يتجاوز تنبؤه هذه النسبة يُقترح له عربون تلقائياً.</p>
            </div>
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>نسبة العربون من قيمة الكشف</span><span className="num text-[var(--gold)]">{s.depositPercent}%</span></div>
              <input type="range" min={10} max={50} step={5} value={s.depositPercent} onChange={(e) => set("depositPercent", Number(e.target.value))} />
            </div>
            <button className="btn btn-primary w-full" disabled={saving} onClick={() => startSave(async () => {
              const r = await updateSettingsAction(s);
              notify(r.message, r.ok ? "ok" : "bad");
              router.refresh();
            })}>
              <Icon name={saving ? "refresh" : "check"} size={15} className={saving ? "spin" : ""} /> حفظ السياسات
            </button>
          </div>
        </div>

        <div className="space-y-5">
          <div className="card card-pad">
            <SectionHead title="🏥 بطاقة العيادة" />
            <div className="space-y-2.5 text-[13px]">
              <div className="flex justify-between"><span className="text-[var(--muted)]">الاسم</span><b>{data.clinic.name}</b></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">المدينة</span><b>{data.clinic.city}</b></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">الأطباء</span><b className="num">{data.counts.doctors}</b></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">ملفات المرضى</span><b className="num">{num(data.counts.patients)}</b></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">المواعيد المسجلة</span><b className="num">{num(data.counts.appts)}</b></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">الرسائل الصادرة</span><b className="num">{num(data.counts.messages)}</b></div>
            </div>
          </div>

          <div className="card card-pad">
            <SectionHead title="🔐 الخصوصية والامتثال" sub="PDPL · جاهزية HIPAA / GDPR" />
            <div className="flex items-start gap-3 mb-4">
              <Toggle checked={privacy} onChange={() => toggle()} />
              <div>
                <p className="text-[13px] font-bold">وضع خصوصية الاستقبال</p>
                <p className="text-[11px] text-[var(--muted)]">تمويه الأسماء والأرقام على كل الشاشات — مرّر فوق العنصر لكشفه مؤقتاً.</p>
              </div>
            </div>
            <ul className="space-y-2 text-[11.5px] text-[var(--muted)]">
              <li className="flex gap-2"><Icon name="check" size={13} className="text-[var(--ok)] shrink-0 mt-0.5" /> تشفير AES-256 أثناء التخزين وTLS 1.3 أثناء النقل</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="text-[var(--ok)] shrink-0 mt-0.5" /> سجل تدقيق لكل وصول للسجلات الطبية (يظهر في ملف كل مريض)</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="text-[var(--ok)] shrink-0 mt-0.5" /> موافقة المريض موثّقة عند إنشاء الملف</li>
              <li className="flex gap-2"><Icon name="check" size={13} className="text-[var(--ok)] shrink-0 mt-0.5" /> الترخيص الصحي يُدار لكل بلد عند التوسع (وزارة الصحة / HIPAA / GDPR)</li>
            </ul>
            <hr className="divider" />
            <button className="btn btn-dark w-full" disabled={exporting} onClick={() => startExport(async () => {
              const r = await exportDataAction();
              if (r.ok) {
                const blob = new Blob([r.json], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `nabdh-export-${todayStr()}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }
              notify(r.message, r.ok ? "ok" : "bad");
            })}>
              <Icon name={exporting ? "refresh" : "download"} size={15} className={exporting ? "spin" : ""} />
              تصدير كامل البيانات (حق نقل البيانات)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}