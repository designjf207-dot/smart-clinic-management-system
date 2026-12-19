"use client";

import Link from "next/link";
import { useState } from "react";
import type { getPricing } from "@/lib/queries";
import { PLAN_NAMES, PLAN_PRICES } from "@/lib/engine";
import { money, num, pct } from "@/lib/format";
import { Chip, Icon, SectionHead } from "@/components/ui";

type Data = Awaited<ReturnType<typeof getPricing>>;

const PLANS = [
  {
    id: "solo", name: "عيادة فردية", price: 349, tagline: "طبيب واحد يبدأ بذكاء",
    features: ["رادار تنبؤ الغياب", "تذكيرات واتساب تلقائية", "ملء تلقائي للفراغات", "فواتير وعربون ذكي", "مساعد نبض الذكي", "ملفات مرضى مشفّرة"],
  },
  {
    id: "growth", name: "عيادة نامية", price: 279, tagline: "2–9 أطباء · الأكثر اختياراً", popular: true,
    features: ["كل مزايا الفردية", "إعادة جدولة دومينو", "قائمة انتظار VIP بالموثوقية", "تقارير خريطة الحرارة", "جدولة متعددة الأطباء", "دعم أولوية خلال ساعة"],
  },
  {
    id: "network", name: "شبكة فروع", price: 219, tagline: "10+ أطباء · مراكز متعددة",
    features: ["كل مزايا النامية", "لوحة موحدة لكل الفروع", "مقارنة أداء الفروع", "صلاحيات مخصصة للأدوار", "API للتكامل مع أنظمتكم", "مدير نجاح مخصص + SLA"],
  },
];

const COMPARE: { label: string; solo: boolean; growth: boolean; network: boolean }[] = [
  { label: "تنبؤ الغياب القابل للتفسير", solo: true, growth: true, network: true },
  { label: "الملء التلقائي + سجل الاسترداد", solo: true, growth: true, network: true },
  { label: "العربون الذكي الديناميكي", solo: true, growth: true, network: true },
  { label: "إعادة جدولة دومينو", solo: false, growth: true, network: true },
  { label: "خريطة حرارة الغياب", solo: false, growth: true, network: true },
  { label: "لوحة موحدة متعددة الفروع", solo: false, growth: false, network: true },
  { label: "تكامل API + مدير نجاح", solo: false, growth: false, network: true },
];

const COMPLIANCE = [
  { icon: "shield", title: "نظام حماية البيانات PDPL", desc: "توافق كامل مع النظام السعودي ولائحته التنفيذية للملفات الصحية." },
  { icon: "lock", title: "تشفير AES-256 + TLS 1.3", desc: "البيانات مشفّرة أثناء التخزين والنقل — حتى نحن لا نقرأها." },
  { icon: "eye", title: "سجل تدقيق غير قابل للعبث", desc: "كل فتح لسجل طبي يوثّق: مَن، متى، ولماذا." },
  { icon: "download", title: "حق نقل البيانات", desc: "تصدير كامل بصيغة JSON بنقرة — بياناتك ملكك دائماً." },
  { icon: "file", title: "جاهزية HIPAA / GDPR", desc: "بنية امتثال تتوسع معك لأي سوق خليجي أو عالمي." },
  { icon: "users", title: "وضع خصوصية الاستقبال", desc: "تمويه الأسماء والأرقام على الشاشة أمام الزوار." },
];

const FAQ = [
  { q: "كيف يعوّض الاشتراك نفسه؟", a: "متوسط العيادة يخسر 8–15% من مواعيدها غياباً. نبض يسترد ~62% من هذه الخسائر عبر الملء الفوري والعربونات والتذكير المزدوج. عيادة بطبيبين ومعدل كشف 300 ر.س تسترد عادة 4,000–7,000 ر.س شهرياً مقابل اشتراك ~558 ر.س." },
  { q: "هل بيانات المرضى الطبية آمنة قانونياً؟", a: "نعم. المنصة مصممة حول PDPL السعودي: تشفير كامل، سجل تدقيق لكل وصول، موافقة المريض، وحق التصدير والحذف. وعند التوسع دولياً نوفر متطلبات HIPAA وGDPR لكل بلد." },
  { q: "هل يتكامل مع واتساب حقيقي؟", a: "نسخة العرض تحاكي قناة الإرسال وتوثّق كل رسالة. الإنتاج يربط WhatsApp Business API رسمياً عبر مزود معتمد، مع نفس المنطق الذكي تماماً." },
  { q: "ماذا لو اعتذر طبيب فجأة؟", a: "وضع الدومينو يعيد توزيع يومه كاملاً على أقرب Slots متاحة خلال ثوانٍ، ويرسل لكل مريض بديله المؤكد — بلا اتصالات يدوية ولا مواعيد ضائعة." },
];

export default function PricingClient({ data }: { data: Data }) {
  const [doctors, setDoctors] = useState(Math.max(1, data.doctorsCount));
  const [fee, setFee] = useState(300);
  const [appts, setAppts] = useState(90);
  const [rate, setRate] = useState(12);

  const monthly = doctors * appts;
  const lost = Math.round(monthly * (rate / 100) * fee);
  const recovered = Math.round(lost * 0.62);
  const planId = doctors >= 10 ? "network" : doctors >= 2 ? "growth" : "solo";
  const cost = PLAN_PRICES[planId] * doctors;
  const net = recovered - cost;
  const multiple = cost > 0 ? recovered / cost : 0;

  return (
    <div className="space-y-8 fade-up">
      <section className="hero p-6 lg:p-10 text-center">
        <div className="relative z-10">
          <Chip tone="brand" className="!bg-white/10 !text-teal-200 border border-white/20">تسعير يعوّض نفسه — أو لا تستحقه</Chip>
          <h2 className="font-display font-black text-2xl lg:text-4xl text-white mt-4">لا تدفع مقابل «جدول مواعيد».<br />ادفع مقابل <span className="text-teal-300">أموال تعود لعيادتك</span>.</h2>
          <p className="text-teal-100/80 text-[13.5px] mt-3 max-w-2xl mx-auto">
            عيادتك الحالية ({data.doctorsCount} أطباء) أنقذ لها نبض <b className="text-teal-300 num">{money(data.recoveredMonth)}</b> هذا الشهر،
            بينما ضاع <b className="num">{money(data.lostMonth)}</b> رغم ذلك. الأنظمة التقليدية تعرض لك الجدول — نحن نحمي الإيراد.
          </p>
        </div>
      </section>

      {/* حاسبة العائد */}
      <section className="card card-pad">
        <SectionHead title="🧮 حاسبة العائد — قدّر ما ينقذه نبض لعيادتك" sub="حرك المؤشرات وشاهد الاشتراك يعوّض نفسه" />
        <div className="grid lg:grid-cols-2 gap-8">
          <div className="space-y-5">
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>عدد الأطباء</span><span className="num text-[var(--brand-ink)]">{doctors}</span></div>
              <input type="range" min={1} max={20} value={doctors} onChange={(e) => setDoctors(Number(e.target.value))} />
            </div>
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>متوسط رسوم الكشف</span><span className="num text-[var(--brand-ink)]">{money(fee)}</span></div>
              <input type="range" min={100} max={800} step={25} value={fee} onChange={(e) => setFee(Number(e.target.value))} />
            </div>
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>مواعيد شهرية لكل طبيب</span><span className="num text-[var(--brand-ink)]">{appts}</span></div>
              <input type="range" min={30} max={220} step={5} value={appts} onChange={(e) => setAppts(Number(e.target.value))} />
            </div>
            <div>
              <div className="flex justify-between text-[12.5px] font-bold mb-1"><span>نسبة الغياب الحالية</span><span className="num text-[var(--bad)]">{pct(rate)}</span></div>
              <input type="range" min={3} max={30} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
            </div>
            <p className="text-[10.5px] text-[var(--muted)]">* التقدير مبني على استرداد 62% من خسائر الغياب — وهو متوسط محافظ حققه المحرك (ملء فوري + عربون + تذكير مزدوج).</p>
          </div>
          <div className="rounded-2xl bg-[var(--deep)] text-white p-6 flex flex-col justify-center">
            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-[10.5px] text-teal-200/70 font-bold">خسائر شهرية بلا نبض</p><p className="num font-black text-xl text-rose-300 mt-1">{money(lost)}</p></div>
              <div><p className="text-[10.5px] text-teal-200/70 font-bold">ينقذها نبض (~62%)</p><p className="num font-black text-xl text-teal-300 mt-1">{money(recovered)}</p></div>
              <div><p className="text-[10.5px] text-teal-200/70 font-bold">اشتراك {PLAN_NAMES[planId]}</p><p className="num font-black text-xl mt-1">{money(cost)}</p></div>
              <div><p className="text-[10.5px] text-teal-200/70 font-bold">صافي المكسب الشهري</p><p className={`num font-black text-xl mt-1 ${net >= 0 ? "text-emerald-300" : "text-amber-300"}`}>{money(net)}</p></div>
            </div>
            <hr className="border-white/10 my-4" />
            <p className="text-center text-[13px]">
              {multiple >= 1 ? <>كل ريال اشتراك يعود <b className="num text-teal-300 text-lg">{multiple.toFixed(1)}×</b> 💚</> : "ارفع عدد المواعيد أو نسبة الغياب لترى العائد الكامل"}
            </p>
            <p className="text-center text-[10.5px] text-teal-100/60 mt-1">{num(monthly)} موعداً شهرياً · الباقة الأنسب: {PLAN_NAMES[planId]}</p>
          </div>
        </div>
      </section>

      {/* الباقات */}
      <section>
        <div className="grid md:grid-cols-3 gap-4">
          {PLANS.map((p) => {
            const current = data.clinic.plan === p.id;
            return (
              <div key={p.id} className={`card card-pad relative flex flex-col ${p.popular ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                {p.popular && <span className="absolute -top-3 start-5 chip chip-brand border border-[var(--brand)]/30">الأكثر اختياراً ⭐</span>}
                {current && <span className="absolute -top-3 end-5 chip chip-deep">باقتك الحالية ✓</span>}
                <h3 className="font-display font-extrabold text-lg">{p.name}</h3>
                <p className="text-[11px] text-[var(--muted)]">{p.tagline}</p>
                <p className="mt-3"><span className="num font-black text-3xl text-[var(--brand-ink)]">{p.price}</span><span className="text-[11.5px] text-[var(--muted)]"> ر.س / طبيب / شهرياً</span></p>
                <ul className="mt-4 space-y-2 text-[12.5px] flex-1">
                  {p.features.map((f) => <li key={f} className="flex gap-2"><Icon name="check" size={14} className="text-[var(--ok)] mt-0.5 shrink-0" /> {f}</li>)}
                </ul>
                <Link href={current ? "/" : "/settings"} className={`btn mt-5 w-full ${current ? "btn-ghost" : p.popular ? "btn-primary" : "btn-soft"}`}>
                  {current ? "أنت هنا — افتح اللوحة" : "فعّل الباقة"}
                </Link>
              </div>
            );
          })}
        </div>
        <p className="text-center text-[11px] text-[var(--muted)] mt-3">كل الباقات: تجربة 14 يوماً بلا بطاقة · إلغاء بأي وقت · خصم 20% للدفع السنوي</p>
      </section>

      {/* مقارنة */}
      <section className="card table-wrap">
        <table className="tbl">
          <thead><tr><th>الميزة</th><th>فردية</th><th>نامية</th><th>شبكة</th></tr></thead>
          <tbody>
            {COMPARE.map((r) => (
              <tr key={r.label}>
                <td className="font-semibold text-[12.5px]">{r.label}</td>
                {[r.solo, r.growth, r.network].map((v, i) => (
                  <td key={i}>{v ? <Icon name="check" size={16} className="text-[var(--ok)]" /> : <Icon name="x" size={14} className="text-[var(--line2)]" />}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الامتثال */}
      <section>
        <SectionHead title="🔐 الخصوصية والترخيص — أساس وليس إضافة" sub="البيانات الطبية أمانة قانونية قبل أن تكون تقنية" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {COMPLIANCE.map((c) => (
            <div key={c.title} className="card card-pad">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-ink)] mb-3"><Icon name={c.icon} size={18} /></span>
              <p className="font-bold text-[13.5px]">{c.title}</p>
              <p className="text-[11.5px] text-[var(--muted)] mt-1">{c.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* أسئلة */}
      <section className="card card-pad">
        <SectionHead title="أسئلة يسألها مديرو العيادات" />
        <div className="space-y-2.5">
          {FAQ.map((f) => (
            <details key={f.q} className="rounded-xl border border-[var(--line)] bg-[var(--surface2)]/60 px-4 py-3">
              <summary className="font-bold text-[13px] flex items-center justify-between gap-3">{f.q}<Icon name="chevL" size={14} className="text-[var(--muted)] shrink-0" /></summary>
              <p className="text-[12.5px] text-[var(--muted)] mt-2.5 leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}