"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, PrivacyProvider, Toasts, usePrivacy } from "./ui";
import { cx, fmtDate, fmtTime, nowTimeStr, todayStr } from "@/lib/format";

const NAV = [
  { href: "/", label: "لوحة القيادة", icon: "pulse" },
  { href: "/appointments", label: "المواعيد", icon: "calendar" },
  { href: "/waitlist", label: "قائمة الانتظار الذكية", icon: "spark" },
  { href: "/patients", label: "المرضى", icon: "users" },
  { href: "/billing", label: "الفواتير والتحصيل", icon: "wallet" },
  { href: "/schedule", label: "جدول الأطباء", icon: "grid" },
  { href: "/insights", label: "التقارير والرؤى", icon: "chart" },
  { href: "/assistant", label: "المساعد الذكي", icon: "bot" },
  { href: "/pricing", label: "الباقات والاشتراك", icon: "tag" },
  { href: "/settings", label: "الإعدادات والامتثال", icon: "settings" },
];

function pageTitle(path: string): string {
  if (path === "/") return "لوحة القيادة";
  const item = NAV.find((n) => n.href !== "/" && path.startsWith(n.href));
  if (path.startsWith("/patients/")) return "ملف المريض";
  return item?.label ?? "نبض";
}

function LiveClock() {
  const [time, setTime] = useState<string>("");
  const [date, setDate] = useState<string>("");
  useEffect(() => {
    const tick = () => { setTime(fmtTime(nowTimeStr())); setDate(fmtDate(todayStr())); };
    tick();
    const id = setInterval(tick, 20000);
    return () => clearInterval(id);
  }, []);
  if (!time) return null;
  return (
    <div className="hidden md:flex items-center gap-2 text-xs text-[var(--muted)]">
      <span className="live-dot" />
      <span className="font-semibold text-[var(--ink)] num">{time}</span>
      <span className="hidden lg:inline">{date}</span>
    </div>
  );
}

function ShellInner({ clinicName, city, planLabel, children }: { clinicName: string; city: string; planLabel: string; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { privacy, toggle } = usePrivacy();
  useEffect(() => { setOpen(false); }, [path]);

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cx("sidebar", open && "open")}>
        <div className="px-5 pt-6 pb-5 flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400/30 to-teal-600/20 border border-teal-300/25 text-teal-300">
            <Icon name="pulse" size={22} />
          </span>
          <div>
            <p className="font-display font-black text-xl text-white leading-none">نبض</p>
            <p className="text-[10px] text-teal-200/70 mt-1">نظام تشغيل العيادات الذكية</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto pb-3">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={cx("nav-link", active && "active")}>
                <Icon name={n.icon} size={17} />
                {n.label}
                {n.href === "/assistant" && <span className="chip chip-deep !text-[9px] !px-2 ms-auto">AI</span>}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-white/10">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-teal-100/80 font-semibold">{clinicName} — {city}</p>
            <div className="flex items-center justify-between mt-1.5">
              <span className="chip chip-deep !text-[10px]">باقة {planLabel}</span>
              <Link href="/pricing" className="text-[10.5px] text-teal-300 font-bold hover:underline">ترقية ←</Link>
            </div>
          </div>
          <div className="flex items-center gap-2.5 mt-3 px-1">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-teal-400/20 text-teal-200 text-xs font-bold">م</span>
            <div className="min-w-0">
              <p className="text-[12px] text-white font-semibold truncate">موظف الاستقبال</p>
              <p className="text-[10px] text-teal-100/60">صلاحية: إدارة كاملة</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="max-w-[1400px] mx-auto px-4 lg:px-7 h-14 flex items-center gap-3">
            <button className="btn btn-ghost btn-xs lg:hidden" onClick={() => setOpen(true)} aria-label="القائمة">
              <Icon name="menu" size={17} />
            </button>
            <h1 className="font-display font-extrabold text-[16px]">{pageTitle(path)}</h1>
            <div className="ms-auto flex items-center gap-2.5">
              <LiveClock />
              <span className="hidden md:block w-px h-5 bg-[var(--line2)]" />
              <button
                className={cx("btn btn-xs", privacy ? "btn-dark" : "btn-ghost")}
                onClick={toggle}
                title="وضع الخصوصية: تمويه الأسماء والأرقام على الشاشة (مرّر فوق العنصر لكشفه)"
              >
                <Icon name={privacy ? "eyeOff" : "eye"} size={14} />
                <span className="hidden sm:inline">{privacy ? "الخصوصية مفعّلة" : "وضع الخصوصية"}</span>
              </button>
              <Link href="/assistant" className="btn btn-primary btn-xs">
                <Icon name="bot" size={14} />
                <span className="hidden sm:inline">اسأل نبض</span>
              </Link>
            </div>
          </div>
        </header>
        <main className="max-w-[1400px] mx-auto px-4 lg:px-7 py-6 grid-fade">{children}</main>
        <footer className="max-w-[1400px] mx-auto px-4 lg:px-7 pb-6 text-[10.5px] text-[var(--muted)] flex items-center gap-2 flex-wrap">
          <Icon name="shield" size={12} />
          <span>بياناتك الطبية مشفّرة ومحمية وفق نظام حماية البيانات الشخصية PDPL — كل وصول للسجلات موثّق.</span>
        </footer>
      </div>
      <Toasts />
    </>
  );
}

export default function Shell(props: { clinicName: string; city: string; planLabel: string; children: ReactNode }) {
  return (
    <PrivacyProvider>
      <ShellInner {...props} />
    </PrivacyProvider>
  );
}