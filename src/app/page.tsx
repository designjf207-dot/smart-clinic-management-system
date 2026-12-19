import Link from "next/link";
import { getDashboard } from "@/lib/queries";
import { STATUS_META } from "@/lib/engine";
import { fmtDate, fmtTime, money, num, pct, timeAgo, todayStr } from "@/lib/format";
import { Avatar, Bars, Chip, Donut, EmptyState, Icon, RiskPill, RunAction, SectionHead, Stat, StatusChip } from "@/components/ui";

export const dynamic = "force-dynamic";

const EVENT_META: Record<string, { icon: string; color: string }> = {
  recovery: { icon: "zap", color: "var(--ok)" },
  deposit: { icon: "shield", color: "var(--gold)" },
  reminder: { icon: "bell", color: "var(--info)" },
  reschedule: { icon: "refresh", color: "var(--violet)" },
  offer: { icon: "spark", color: "var(--warn)" },
  noshow: { icon: "alert", color: "var(--bad)" },
  invoice: { icon: "wallet", color: "var(--brand)" },
  record_access: { icon: "lock", color: "var(--muted)" },
  record: { icon: "file", color: "var(--muted)" },
};

const DONUT_COLORS: Record<string, string> = {
  completed: "#0E8F7E", confirmed: "#16A34A", scheduled: "#0369A1", cancelled: "#D97706", no_show: "#E11D48",
};

export default async function DashboardPage() {
  const d = await getDashboard();
  const today = todayStr();
  const activeToday = d.todayAppts.filter((a) => a.status !== "cancelled");

  return (
    <div className="space-y-5 fade-up">
      {/* البطل */}
      <section className="hero p-6 lg:p-8">
        <svg className="absolute inset-x-0 top-6 w-full opacity-30 pointer-events-none" height="70" viewBox="0 0 600 70" preserveAspectRatio="none">
          <path className="ecg-path" d="M0 35h120l15-12 15 24 12-40 14 52 12-24h90l15-12 15 24 12-40 14 52 12-24h120l15-12 15 24 12-40 14 52 12-24h90" fill="none" stroke="#2dd4bf" strokeWidth="2" />
        </svg>
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-teal-200/90 text-xs font-semibold flex items-center gap-2">
              <span className="live-dot" /> {fmtDate(today)} · {d.clinic.name}
            </p>
            <h2 className="font-display font-black text-2xl lg:text-[32px] mt-2 text-white">
              {d.greeting} 👋 عيادتك تنبض بذكاء
            </h2>
            <p className="text-teal-100/80 text-[13px] mt-1.5 max-w-xl">
              {d.kpis.gapsCount > 0
                ? `لديك ${d.kpis.gapsCount} فراغ من إلغاءات بقيمة ${money(d.kpis.gapsValue)} — المحرك جاهز لملئها فوراً من قائمة الانتظار.`
                : "لا فراغات مهددة اليوم. المحرس الذكي يراقب المواعيد عالية الخطر ويؤمّنها تلقائياً."}
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              <Link href={`/appointments?new=1&date=${today}`} className="btn btn-lg bg-white !text-[var(--deep)] hover:bg-teal-50">
                <Icon name="plus" size={17} /> موعد جديد
              </Link>
              <RunAction action="remindTomorrow" label="ذكّر مرضى الغد" icon="bell" className="btn btn-lg bg-white/10 !text-white border !border-white/25 hover:bg-white/20" />
              {d.kpis.gapsCount > 0 && (
                <RunAction action="backfillWeek" label="املأ الفراغات تلقائياً" icon="spark" className="btn btn-lg bg-amber-400/90 !text-amber-950 hover:bg-amber-300" />
              )}
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.07] border border-white/15 backdrop-blur p-4 min-w-[250px]">
            <p className="text-[10.5px] text-teal-200/80 font-bold">الموعد التالي</p>
            {d.nextAppt ? (
              <div className="mt-2 flex items-center gap-3">
                <Avatar name={d.nextAppt.patientName} color="#2dd4bf" size={40} />
                <div>
                  <p className="font-bold text-white text-sm pii">{d.nextAppt.patientName}</p>
                  <p className="text-[11.5px] text-teal-100/80">{d.nextAppt.doctorName} · <span className="num">{fmtTime(d.nextAppt.time)}</span></p>
                </div>
                <span className="ms-auto"><RiskPill risk={d.nextAppt.risk} compact /></span>
              </div>
            ) : (
              <p className="text-teal-100/70 text-xs mt-2">انتهت مواعيد اليوم — استراحة مستحقة ☕</p>
            )}
            <div className="flex gap-4 mt-3 pt-3 border-t border-white/10 text-center">
              <div><p className="num font-extrabold text-white text-lg">{d.kpis.todayCount}</p><p className="text-[10px] text-teal-200/70">موعد اليوم</p></div>
              <div><p className="num font-extrabold text-white text-lg">{num(d.kpis.todayExpected)}</p><p className="text-[10px] text-teal-200/70">ر.س متوقعة</p></div>
              <div><p className="num font-extrabold text-white text-lg">{d.kpis.waiting}</p><p className="text-[10px] text-teal-200/70">بالانتظار</p></div>
            </div>
          </div>
        </div>
      </section>

      {/* مؤشرات المال */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat icon="wallet" tone="ok" label="إيرادات محققة (هذا الشهر)" value={money(d.kpis.revenue)} sub={`${num(d.kpis.patientsCount)} مريضاً مسجلاً في النظام`} />
        <Stat icon="down" tone="bad" label="خسائر الغياب (هذا الشهر)" value={money(d.kpis.lost)} sub={`${d.kpis.cancelledCount} إلغاءً إضافياً — قابل للتحويل لإيراد`} />
        <Stat icon="zap" tone="brand" label="أنقذها نبض (استرداد)" value={money(d.kpis.recovered)} sub={<span className="chip chip-ok">العائد {d.kpis.roi.toFixed(1)}× تكلفة الاشتراك</span>} />
        <Stat icon="alert" tone="warn" label="معدل الغياب" value={pct(d.kpis.noShowRate)} sub={d.kpis.noShowRate <= 8 ? "ضمن الهدف (< 8%) — أداء ممتاز" : "أعلى من الهدف (8%) — فعّل العربونات"} />
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* جدول اليوم */}
        <div className="card card-pad xl:col-span-2">
          <SectionHead title="نبض اليوم" sub={`${activeToday.length} موعداً عبر ${d.kpis.doctorsCount} أطباء`}>
            <Link href="/appointments" className="btn btn-ghost btn-xs">الجدول الكامل <Icon name="chevL" size={13} /></Link>
          </SectionHead>
          {d.todayAppts.length === 0 ? (
            <EmptyState icon="calendar" title="لا مواعيد اليوم" sub="الجمعة إجازة العيادة — أو أضف موعداً جديداً" />
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {d.todayAppts.slice(0, 9).map((a) => (
                <div key={a.id} className="flex items-center gap-3 py-2.5">
                  <span className="num text-xs font-bold w-16 shrink-0 text-[var(--muted)]">{fmtTime(a.time)}</span>
                  <span className="w-1 h-8 rounded-full shrink-0" style={{ background: a.doctorColor }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate pii">{a.patientName}</p>
                    <p className="text-[11px] text-[var(--muted)] truncate">{a.doctorName} · {a.kind} · <span className="num">{money(a.fee)}</span></p>
                  </div>
                  <StatusChip status={a.status} />
                  <span className="hidden sm:block"><RiskPill risk={a.risk} compact /></span>
                  {(a.status === "scheduled" || a.status === "confirmed") && (
                    <RunAction action="complete" payload={{ id: a.id }} label="إنهاء" icon="check" className="btn btn-soft btn-xs hidden md:inline-flex" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* رادار الخطر */}
        <div className="space-y-5">
          <div className="card card-pad">
            <SectionHead title="رادار الخطر 🔴" sub="مواعيد يُتوقع غيابها خلال 7 أيام" />
            {d.upcomingHigh.length === 0 ? (
              <EmptyState icon="shield" title="لا مواعيد عالية الخطر" sub="التذكيرات والعربونات تؤمّن جدولك" />
            ) : (
              <div className="space-y-3">
                {d.upcomingHigh.map((a) => (
                  <div key={a.id} className="flex items-center gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold truncate pii">{a.patientName}</p>
                      <p className="text-[10.5px] text-[var(--muted)]">{fmtDate(a.date)} · {fmtTime(a.time)}</p>
                    </div>
                    <RiskPill risk={a.risk} compact />
                    {a.depositPaid > 0 ? (
                      <Chip tone="gold">مؤمّن</Chip>
                    ) : (
                      <RunAction action="markDeposit" payload={{ apptId: a.id }} label="عربون" icon="shield" className="btn btn-xs bg-[#fdf0dc] text-[var(--gold)] hover:bg-[#fbe4c2]" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card card-pad">
            <SectionHead title="حالة المواعيد (30 يوماً)" />
            <Donut
              parts={d.statusMix.filter((s) => s.count > 0).map((s) => ({ value: s.count, color: DONUT_COLORS[s.status], label: STATUS_META[s.status].label }))}
              center={num(d.statusMix.reduce((s, x) => s + x.count, 0))}
              sub="موعداً"
              size={132}
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="card card-pad xl:col-span-2">
          <SectionHead title="إيرادات الأسبوع + المسترد" sub="الذهبي = أموال أنقذها المحرك من فراغات الإلغاء">
            <div className="flex items-center gap-3 text-[10.5px] text-[var(--muted)]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[var(--brand)]" /> محقق</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> مسترد</span>
            </div>
          </SectionHead>
          <Bars data={d.weekSeries.map((w) => ({ label: w.label, value: w.value, extra: w.recovered }))} currency height={140} />
        </div>
        <div className="card card-pad">
          <SectionHead title="سجل النبض" sub="كل حدث موثّق لحظياً" />
          <div className="space-y-3">
            {d.feed.map((e) => {
              const meta = EVENT_META[e.kind] ?? { icon: "pulse", color: "var(--muted)" };
              return (
                <div key={e.id} className="flex gap-2.5 items-start">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0 mt-0.5" style={{ background: `color-mix(in srgb, ${meta.color} 12%, white)`, color: meta.color }}>
                    <Icon name={meta.icon} size={13} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11.5px] leading-snug">{e.note}</p>
                    <p className="text-[10px] text-[var(--muted)] mt-0.5">{timeAgo(e.createdAt)}{e.amount > 0 && <span className="num font-bold text-[var(--ok)]"> · +{money(e.amount)}</span>}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}