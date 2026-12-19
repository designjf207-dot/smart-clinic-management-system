"use client";

/* مكتبة مكونات نبض: أيقونات، رسوم SVG يدوية، رادار الخطر، نوافذ، أزرار تنفيذ */
import {
  createContext, useContext, useEffect, useState, useTransition,
  type ReactNode,
} from "react";
import {
  acceptOfferAction, backfillWeekAction, completeAction, confirmAction, declineOfferAction,
  invoiceReminderAction, markDepositAction, noShowAction, offerSlotAction, remindAction, remindTomorrowAction,
} from "@/app/actions";
import { RISK_META, REMINDER_META, STATUS_META, type ActionResult, type Risk } from "@/lib/engine";
import { WEEKDAYS_SHORT, cx, money, num } from "@/lib/format";

/* ---------------- أيقونات ---------------- */

const PATHS: Record<string, ReactNode> = {
  pulse: <path d="M3 12h4l2-7 4 14 2-7h6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5.5a2.8 2.8 0 1 1 1.5 5.2M17.5 14.2c2.6.5 4 2.4 4 5.3" /></>,
  wallet: <><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M16 12h.01M3 9h18" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  chart: <path d="M3 21h18M7 21v-8M12 21V7M17 21V10" />,
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M12 8V5M9 13h.01M15 13h.01M9 17h6" /><circle cx="12" cy="3.5" r="1.2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" /></>,
  tag: <><path d="M20.6 13.4L12 22 2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.3" /></>,
  bell: <><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10.3 21a2 2 0 0 0 3.4 0" /></>,
  shield: <><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" /><path d="M9 12l2 2 4-4" /></>,
  spark: <path d="M12 2l2.2 5.8L20 10l-5.8 2.2L12 18l-2.2-5.8L4 10l5.8-2.2z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4 12l5 5L20 7" />,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z" />,
  whatsapp: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>,
  alert: <><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 4.2A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3 3.9M6.6 6.6A16.7 16.7 0 0 0 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.9-.8" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></>,
  send: <path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />,
  refresh: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>,
  chevL: <path d="M15 6l-6 6 6 6" />,
  chevR: <path d="M9 6l6 6-6 6" />,
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  down: <path d="M12 5v14M19 12l-7 7-7-7" />,
  zap: <path d="M13 2L3 14h7l-1 8 11-13h-7z" />,
  inbox: <><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5h13l3.5 7v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7z" /></>,
  star: <path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z" />,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5M12 15V3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></>,
  filter: <path d="M22 3H2l8 9.5V19l4 2v-8.5z" />,
};

export function Icon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={cx("shrink-0", className)} aria-hidden>
      {PATHS[name] ?? PATHS.pulse}
    </svg>
  );
}

/* ---------------- الخصوصية ---------------- */

const PrivacyCtx = createContext<{ privacy: boolean; toggle: () => void }>({ privacy: false, toggle: () => {} });

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [privacy, setPrivacy] = useState(false);
  useEffect(() => {
    setPrivacy(localStorage.getItem("nabdh-privacy") === "1");
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("privacy", privacy);
    localStorage.setItem("nabdh-privacy", privacy ? "1" : "0");
  }, [privacy]);
  return <PrivacyCtx.Provider value={{ privacy, toggle: () => setPrivacy((p) => !p) }}>{children}</PrivacyCtx.Provider>;
}

export function usePrivacy() {
  return useContext(PrivacyCtx);
}

/* ---------------- تنبيهات ---------------- */

export function notify(message: string, tone: "ok" | "bad" = "ok") {
  window.dispatchEvent(new CustomEvent("nabdh:toast", { detail: { message, tone, id: Date.now() + Math.random() } }));
}

interface ToastItem { id: number; message: string; tone: "ok" | "bad" }

export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as ToastItem;
      setItems((prev) => [...prev.slice(-3), d]);
      setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== d.id)), 4600);
    };
    window.addEventListener("nabdh:toast", on);
    return () => window.removeEventListener("nabdh:toast", on);
  }, []);
  return (
    <div className="toast-stack">
      {items.map((t) => (
        <div key={t.id} className={cx("toast", t.tone === "ok" ? "toast-ok" : "toast-bad")} onClick={() => setItems((p) => p.filter((x) => x.id !== t.id))}>
          <Icon name={t.tone === "ok" ? "check" : "alert"} size={17} className={t.tone === "ok" ? "text-teal-300" : "text-rose-300"} />
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------- أساسيات ---------------- */

export function Chip({ tone = "muted", children, className }: { tone?: string; children: ReactNode; className?: string }) {
  return <span className={cx("chip", `chip-${tone}`, className)}>{children}</span>;
}

export function StatusChip({ status }: { status: string }) {
  const m = STATUS_META[status] ?? { label: status, tone: "muted" };
  return <Chip tone={m.tone}>{m.label}</Chip>;
}

export function ReminderChip({ reminder }: { reminder: string }) {
  const m = REMINDER_META[reminder] ?? { label: reminder, tone: "muted" };
  return <Chip tone={m.tone}>{m.label}</Chip>;
}

export function Avatar({ name, color = "#0E8F7E", size = 36 }: { name: string; color?: string; size?: number }) {
  const words = name.replace("د. ", "").split(" ").filter(Boolean);
  const initials = words.slice(0, 2).map((w) => w[0]).join("");
  return (
    <span className="inline-flex items-center justify-center rounded-full font-bold shrink-0" style={{ width: size, height: size, background: `${color}1e`, color, fontSize: size * 0.36 }}>
      {initials}
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

export function SectionHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
      <div>
        <h2 className="section-title">{title}</h2>
        {sub && <p className="text-xs text-[var(--muted)] mt-0.5">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title, sub }: { icon?: string; title: string; sub?: string }) {
  return (
    <div className="text-center py-10 px-4">
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-ink)] mb-3">
        <Icon name={icon} size={22} />
      </span>
      <p className="font-bold text-sm">{title}</p>
      {sub && <p className="text-xs text-[var(--muted)] mt-1 max-w-xs mx-auto">{sub}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} className={cx("toggle", checked && "on")} onClick={() => onChange(!checked)} />;
}

const TONE_COLOR: Record<string, string> = {
  brand: "var(--brand)", ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)",
  info: "var(--info)", violet: "var(--violet)", gold: "var(--gold)", muted: "var(--muted)",
};
const TONE_SOFT: Record<string, string> = {
  brand: "var(--brand-soft)", ok: "var(--ok-soft)", warn: "var(--warn-soft)", bad: "var(--bad-soft)",
  info: "var(--info-soft)", violet: "var(--violet-soft)", gold: "#fdf0dc", muted: "#edf2f0",
};

export function Stat({ icon, label, value, sub, tone = "brand", children }: { icon: string; label: string; value: string; sub?: ReactNode; tone?: string; children?: ReactNode }) {
  return (
    <div className="card card-pad flex items-start gap-3.5">
      <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0" style={{ background: TONE_SOFT[tone], color: TONE_COLOR[tone] }}>
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[var(--muted)]">{label}</p>
        <p className="stat-value num mt-0.5" style={{ color: TONE_COLOR[tone] }}>{value}</p>
        {sub && <div className="text-[11.5px] text-[var(--muted)] mt-1">{sub}</div>}
        {children}
      </div>
    </div>
  );
}

/* ---------------- رادار الخطر ---------------- */

export function RiskPill({ risk, compact = false }: { risk: Risk; compact?: boolean }) {
  const meta = RISK_META[risk.level];
  return (
    <details className="risk-wrap">
      <summary className={cx("risk-pill", `risk-${risk.level}`)}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: "currentColor" }} />
        <span className="num">{risk.score}%</span>
        {!compact && <span>{meta.label}</span>}
      </summary>
      <div className="risk-pop text-start">
        <p className="text-xs font-bold mb-2 flex items-center gap-1.5"><Icon name="zap" size={13} /> لماذا هذا التوقع؟</p>
        <div className="space-y-1.5 max-h-44 overflow-y-auto">
          {risk.factors.map((f, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="text-[var(--ink)]">{f.label}</span>
              <span className={cx("num font-bold shrink-0", f.impact > 0 ? "text-[var(--bad)]" : "text-[var(--ok)]")}>
                {f.impact > 0 ? `+${f.impact}` : f.impact}
              </span>
            </div>
          ))}
        </div>
        <hr className="divider" />
        <div className="risk-bar mb-2">
          <div className="h-full rounded-full" style={{ width: `${risk.score}%`, background: risk.level === "high" ? "var(--bad)" : risk.level === "medium" ? "var(--warn)" : "var(--ok)" }} />
        </div>
        <p className="text-[11px] font-semibold text-[var(--brand-ink)]">التوصية: {meta.action}</p>
      </div>
    </details>
  );
}

/* ---------------- نوافذ ---------------- */

export function Modal({ open, onClose, title, children, wide = false, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx("modal", wide && "modal-wide")}>
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[var(--line)] sticky top-0 bg-[var(--surface)] z-10 rounded-t-[20px]">
          <h3 className="font-bold text-[15px] font-display">{title}</h3>
          <button className="btn btn-ghost btn-xs" onClick={onClose} aria-label="إغلاق"><Icon name="x" size={15} /></button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="px-5 pb-5 flex gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- رسوم بيانية يدوية ---------------- */

export function Ring({ value, size = 46, stroke = 5, color = "var(--brand)", suffix = "" }: { value: number; size?: number; stroke?: number; color?: string; suffix?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e8efec" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, value)) / 100} ${c}`} />
      </svg>
      <span className="absolute num font-bold" style={{ fontSize: size * 0.26, color }}>{Math.round(value)}{suffix}</span>
    </span>
  );
}

export function Bars({ data, height = 130, currency = false }: { data: { label: string; value: number; extra?: number }[]; height?: number; currency?: boolean }) {
  const fmt = currency ? money : num;
  const max = Math.max(1, ...data.map((d) => d.value + (d.extra ?? 0)));
  return (
    <div className="flex items-end gap-2" style={{ height: height + 30 }}>
      {data.map((d, i) => {
        const total = d.value + (d.extra ?? 0);
        return (
          <div key={i} className="bars-col" title={`${d.label}: ${fmt(d.value)}${d.extra ? ` + مسترد ${fmt(d.extra)}` : ""}`}>
            <div className="bars-track" style={{ height }}>
              <div style={{ height: `${(d.value / max) * 100}%`, background: "linear-gradient(180deg,#14b8a6,var(--brand))" }} />
              {(d.extra ?? 0) > 0 && <div style={{ height: `${((d.extra ?? 0) / max) * 100}%`, background: "linear-gradient(180deg,#fbbf24,#d97706)" }} />}
            </div>
            <span className="text-[10px] text-[var(--muted)] font-semibold truncate max-w-full">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({ parts, size = 150, thickness = 17, center, sub }: { parts: { value: number; color: string; label: string }[]; size?: number; thickness?: number; center: string; sub?: string }) {
  const total = Math.max(1, parts.reduce((s, p) => s + p.value, 0));
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef3f1" strokeWidth={thickness} />
          {parts.map((p, i) => {
            const len = (p.value / total) * c;
            const off = -acc;
            acc += len;
            return <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={thickness} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={off} />;
          })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="num font-extrabold text-xl font-display">{center}</span>
          {sub && <span className="text-[10px] text-[var(--muted)]">{sub}</span>}
        </span>
      </span>
      <div className="space-y-1.5 text-xs min-w-32">
        {parts.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} />
            <span className="text-[var(--muted)] flex-1">{p.label}</span>
            <span className="num font-bold">{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Spark({ values, width = 130, height = 34, color = "var(--brand)" }: { values: number[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(1, ...values);
  const min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * width},${height - 3 - ((v - min) / Math.max(1, max - min)) * (height - 6)}`).join(" ");
  return (
    <svg width={width} height={height} className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Heatmap({ rows, hours }: { rows: { wd: number; cells: { h: number; n: number; rate: number }[] }[]; hours: number[] }) {
  const hourLabel = (h: number) => (h < 12 ? `${h}ص` : `${h === 12 ? 12 : h - 12}م`);
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `52px repeat(${hours.length}, 1fr)` }}>
          <span />
          {hours.map((h) => <span key={h} className="text-[10px] text-center text-[var(--muted)] font-semibold">{hourLabel(h)}</span>)}
          {rows.map((row) => (
            <div key={row.wd} className="contents">
              <span className="text-[11px] font-bold text-[var(--muted)] flex items-center">{WEEKDAYS_SHORT[row.wd]}</span>
              {row.cells.map((c) => (
                <div
                  key={c.h}
                  className="heat-cell"
                  title={`${WEEKDAYS_SHORT[row.wd]} ${hourLabel(c.h)} — ${c.n > 0 ? `غياب ${Math.round(c.rate)}% من ${c.n} مواعيد` : "لا بيانات"}`}
                  style={{ background: c.n === 0 ? "#eef3f1" : `rgba(225, 29, 72, ${0.08 + 0.85 * (c.rate / 100)})` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 mt-3 text-[10.5px] text-[var(--muted)]">
          <span>غياب أقل</span>
          <span className="h-2 flex-1 max-w-40 rounded-full" style={{ background: "linear-gradient(to left, rgba(225,29,72,0.08), rgba(225,29,72,0.93))" }} />
          <span>غياب أعلى</span>
        </div>
      </div>
    </div>
  );
}

/* ---------------- زر تنفيذ أمر ---------------- */

type Payload = Record<string, string | number | boolean | undefined>;

const ACTION_MAP = {
  backfillWeek: () => backfillWeekAction(),
  remindTomorrow: () => remindTomorrowAction(),
  confirm: (p: Payload) => confirmAction(Number(p.id)),
  remind: (p: Payload) => remindAction(Number(p.id)),
  complete: (p: Payload) => completeAction(Number(p.id)),
  noshow: (p: Payload) => noShowAction(Number(p.id)),
  markDeposit: (p: Payload) => markDepositAction(Number(p.apptId)),
  acceptOffer: (p: Payload) => acceptOfferAction(Number(p.waitId)),
  declineOffer: (p: Payload) => declineOfferAction(Number(p.waitId)),
  offerSlot: (p: Payload) => offerSlotAction(Number(p.apptId), Number(p.waitId)),
  invoiceReminder: (p: Payload) => invoiceReminderAction(Number(p.id)),
} satisfies Record<string, (p: Payload) => Promise<ActionResult>>;

export type RunActionName = keyof typeof ACTION_MAP;

export function RunAction({ action, payload = {}, label, icon, className = "btn btn-soft btn-xs", busyLabel }: { action: RunActionName; payload?: Payload; label: string; icon?: string; className?: string; busyLabel?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className={className}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await ACTION_MAP[action](payload);
          notify(r.message, r.ok ? "ok" : "bad");
        })
      }
    >
      <Icon name={pending ? "refresh" : icon ?? "zap"} size={14} className={pending ? "spin" : ""} />
      {pending ? busyLabel ?? "جارٍ التنفيذ…" : label}
    </button>
  );
}