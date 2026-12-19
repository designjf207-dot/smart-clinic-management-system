import { getInsights } from "@/lib/queries";
import { PLAN_PRICES } from "@/lib/engine";
import { money, num, pct, WEEKDAYS } from "@/lib/format";
import { Bars, Chip, Heatmap, Icon, SectionHead, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const d = await getInsights();
  const total = Math.max(1, d.funnel.booked);
  const planCost = PLAN_PRICES[d.clinic.plan] * d.doctorPerf.length;
  const roi = planCost > 0 ? d.recoveredTotal / planCost : 0;
  const noShowRate = d.funnel.completed + d.funnel.noShow > 0 ? (d.funnel.noShow / (d.funnel.completed + d.funnel.noShow)) * 100 : 0;
  const maxReason = Math.max(1, ...d.reasonRows.map((r) => r.count));

  const tips: string[] = [];
  if (d.worst) tips.push(`فعّل العربون الإلزامي ليوم ${WEEKDAYS[d.worst.wd]} (${d.worst.h}:00–${d.worst.h + 1}:00) — أعلى فترة غياب (${Math.round(d.worst.rate)}%).`);
  if (noShowRate > 8) tips.push("معدل الغياب أعلى من الهدف 8% — شغّل التذكير المزدوج (قبل 48س و6س) من الإعدادات.");
  if (d.reasonRows[0]) tips.push(`أكثر سبب إلغاء: «${d.reasonRows[0].label}» — عالج جذر المشكلة (مثلاً مرونة مواعيد بعد العمل).`);
  tips.push("وجّه المرضى عالية الموثوقية لقائمة انتظار VIP — مكافأة الالتزام ترفع ولاء المرضى.");

  return (
    <div className="space-y-5 fade-up">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat icon="calendar" tone="info" label="مواعيد آخر 30 يوماً" value={num(d.funnel.booked)} sub={`${d.funnel.confirmed} أكدوا الحضور مسبقاً`} />
        <Stat icon="check" tone="ok" label="زيارات مكتملة" value={num(d.funnel.completed)} sub={`${pct((d.funnel.completed / total) * 100)} من الحجوزات`} />
        <Stat icon="down" tone="bad" label="خسارة الغياب" value={money(d.lostTotal)} sub={`${d.funnel.noShow} غياباً بدون إشعار`} />
        <Stat icon="zap" tone="brand" label="مسترد بواسطة نبض" value={money(d.recoveredTotal)} sub={<span className="chip chip-ok">{roi.toFixed(1)}× تكلفة الاشتراك ({money(planCost)})</span>} />
      </div>

      {/* مسار الموعد */}
      <div className="card card-pad">
        <SectionHead title="مسار الموعد — من الحجز إلى الإيراد" sub="أين تتسرب الأموال؟" />
        <div className="space-y-3">
          {[
            { label: "حجوزات", n: d.funnel.booked, color: "var(--info)" },
            { label: "أكدوا الحضور", n: d.funnel.confirmed, color: "var(--ok)" },
            { label: "زيارات مكتملة (إيراد)", n: d.funnel.completed, color: "var(--brand)" },
            { label: "إلغاءات (قابلة للملء)", n: d.funnel.cancelled, color: "var(--warn)" },
            { label: "غياب بدون إشعار (خسارة)", n: d.funnel.noShow, color: "var(--bad)" },
          ].map((r) => (
            <div key={r.label} className="flex items-center gap-3">
              <span className="text-[11.5px] font-semibold w-44 shrink-0">{r.label}</span>
              <div className="flex-1 h-6 rounded-lg bg-[var(--surface2)] overflow-hidden">
                <div className="h-full rounded-lg flex items-center justify-end px-2 transition-all" style={{ width: `${Math.max(4, (r.n / total) * 100)}%`, background: `color-mix(in srgb, ${r.color} 82%, white)` }}>
                  <span className="num text-[10.5px] font-black text-white">{r.n}</span>
                </div>
              </div>
              <span className="num text-[11px] text-[var(--muted)] w-10 text-end">{pct((r.n / total) * 100)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* خريطة الحرارة */}
        <div className="card card-pad">
          <SectionHead title="🔥 خريطة حرارة الغياب" sub="نسبة الغياب حسب اليوم × الساعة (آخر 30 يوماً)" />
          <Heatmap rows={d.heat} hours={d.hours} />
          {d.worst && (
            <div className="mt-4 rounded-xl bg-[var(--bad-soft)] p-3.5 text-[12px] flex gap-2.5">
              <Icon name="alert" size={16} className="text-[var(--bad)] shrink-0 mt-0.5" />
              <p><b>اكتشاف المحرك:</b> {WEEKDAYS[d.worst.wd]} الساعة {d.worst.h}:00 هي أخطر فترة ({Math.round(d.worst.rate)}% غياب من {d.worst.n} مواعيد). التوصية: عربون إلزامي أو حجز مزدوج مدروس لهذه الفترة.</p>
            </div>
          )}
        </div>

        {/* أسباب الإلغاء */}
        <div className="card card-pad">
          <SectionHead title="لماذا يُلغى؟" sub="أسباب الإلغاء — عالج الجذر لا العرَض" />
          <div className="space-y-3">
            {d.reasonRows.map((r) => (
              <div key={r.label}>
                <div className="flex justify-between text-[12px] mb-1">
                  <span className="font-semibold">{r.label}</span>
                  <span className="num font-bold text-[var(--muted)]">{r.count}</span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--surface2)] overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-l from-amber-400 to-amber-600" style={{ width: `${(r.count / maxReason) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <hr className="divider" />
          <div className="rounded-xl bg-[var(--brand-soft)] p-3.5">
            <p className="text-[12px] font-bold mb-2 flex items-center gap-1.5"><Icon name="spark" size={14} /> توصيات المحرك التنفيذية</p>
            <ul className="space-y-1.5 text-[11.5px] text-[var(--ink)]">
              {tips.map((t, i) => <li key={i}>• {t}</li>)}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="card card-pad xl:col-span-3">
          <SectionHead title="الإيراد الأسبوعي + المسترد" sub="8 أسابيع — الذهبي ما أنقذه المحرك">
            <div className="flex items-center gap-3 text-[10.5px] text-[var(--muted)]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[var(--brand)]" /> محقق</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> مسترد</span>
            </div>
          </SectionHead>
          <Bars data={d.weeks.map((w) => ({ label: w.label, value: w.completed, extra: w.recovered }))} currency height={150} />
        </div>
        <div className="card card-pad xl:col-span-2">
          <SectionHead title="أداء الأطباء" sub="مرتّب حسب الإيراد المحقق" />
          <div className="space-y-3.5">
            {d.doctorPerf.map((doc) => (
              <div key={doc.id} className="flex items-center gap-3">
                <span className="w-2.5 h-9 rounded-full shrink-0" style={{ background: doc.color }} />
                <div className="flex-1 min-w-0">
                  <p className="text-[12.5px] font-bold truncate">{doc.name}</p>
                  <p className="text-[10.5px] text-[var(--muted)]">{doc.specialty} · {doc.completed} زيارة</p>
                </div>
                <div className="text-end">
                  <p className="num font-extrabold text-[13px]">{money(doc.revenue)}</p>
                  <Chip tone={doc.rate > 12 ? "bad" : doc.rate > 8 ? "warn" : "ok"}>غياب {pct(doc.rate)}</Chip>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}