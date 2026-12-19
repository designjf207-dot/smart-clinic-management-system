"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { assistantAskAction, assistantRunAction } from "@/app/actions";
import type { AssistantActionId, AssistantReply } from "@/lib/engine";
import { money } from "@/lib/format";
import { Icon } from "@/components/ui";

interface Welcome { clinicName: string; todayCount: number; gaps: number; highRisk: number; recovered: number }
interface Msg { id: number; role: "user" | "bot"; text?: string; reply?: AssistantReply }

const QUICK = [
  "لخّص يومي",
  "كم أنقذنا هذا الشهر؟",
  "املأ الفراغات",
  "ذكّر مرضى الغد",
  "أعلى المواعيد خطراً",
  "خطة العربونات",
  "الأكثر التزاماً",
  "الفواتير",
];

const TONE: Record<string, string> = { ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)", info: "var(--info)" };

let seq = 10;

export default function AssistantClient({ welcome }: { welcome: Welcome }) {
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 1, role: "bot",
      reply: {
        lines: [
          `أهلاً 👋 أنا «نبض»، المساعد الإداري الذكي لـ${welcome.clinicName}.`,
          `اليوم: ${welcome.todayCount} موعداً نشطاً${welcome.gaps > 0 ? `، و${welcome.gaps} فراغاً يمكن ملؤه فوراً` : ""}${welcome.highRisk > 0 ? `، و${welcome.highRisk} مواعيد عالية الخطر أراقبها` : ""}.`,
          `هذا الشهر أنقذت للعيادة ${money(welcome.recovered)} 💚`,
          "اسألني بالعربية، أو اضغط أمراً سريعاً — أنفّذ على بياناتك الحقيقية فوراً:",
        ],
        actions: [
          { id: "summaryToday", label: "📋 ملخص اليوم" },
          { id: "backfillWeek", label: "🧩 املأ الفراغات" },
          { id: "roiReport", label: "💰 العائد المالي" },
        ],
      },
    },
  ]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  const ask = async (text: string) => {
    if (!text.trim() || typing) return;
    setMsgs((m) => [...m, { id: ++seq, role: "user", text }]);
    setInput("");
    setTyping(true);
    try {
      const reply = await assistantAskAction(text);
      setMsgs((m) => [...m, { id: ++seq, role: "bot", reply }]);
    } finally {
      setTyping(false);
    }
  };

  const run = async (id: AssistantActionId, label: string) => {
    if (typing) return;
    setMsgs((m) => [...m, { id: ++seq, role: "user", text: label }]);
    setTyping(true);
    try {
      const reply = await assistantRunAction(id);
      setMsgs((m) => [...m, { id: ++seq, role: "bot", reply }]);
    } finally {
      setTyping(false);
    }
  };

  return (
    <div className="fade-up max-w-3xl mx-auto">
      <div className="card overflow-hidden flex flex-col" style={{ height: "calc(100vh - 190px)", minHeight: 480 }}>
        <div className="px-5 py-3.5 border-b border-[var(--line)] bg-gradient-to-l from-[var(--brand-soft)]/70 to-transparent flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[var(--deep)] text-teal-300">
            <Icon name="bot" size={20} />
          </span>
          <div>
            <p className="font-display font-extrabold text-[15px]">نبض — المساعد الإداري الذكي</p>
            <p className="text-[10.5px] text-[var(--muted)] flex items-center gap-1.5"><span className="live-dot !w-1.5 !h-1.5" /> متصل ببيانات العيادة لحظياً · ينفّذ ولا يقترح فقط</p>
          </div>
        </div>

        <div ref={boxRef} className="flex-1 overflow-y-auto p-5 space-y-4 bg-[var(--surface2)]/50">
          {msgs.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end"><div className="bubble-user">{m.text}</div></div>
            ) : (
              <div key={m.id} className="flex gap-2.5 items-start">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--deep)] text-teal-300 shrink-0 mt-1"><Icon name="bot" size={14} /></span>
                <div className="bubble-bot space-y-2.5">
                  {m.reply?.lines.map((l, i) => <p key={i} className="leading-relaxed">{l}</p>)}
                  {m.reply?.cards && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {m.reply.cards.map((c, i) => (
                        <div key={i} className="rounded-xl border border-[var(--line)] bg-[var(--surface2)] p-2.5 text-center">
                          <p className="num font-extrabold text-[14px]" style={{ color: TONE[c.tone ?? "info"] }}>{c.value}</p>
                          <p className="text-[9.5px] text-[var(--muted)] font-bold mt-0.5">{c.label}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.reply?.actions && m.reply.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.reply.actions.map((a) => (
                        <button key={a.id} className="btn btn-primary btn-xs" onClick={() => run(a.id, a.label)} disabled={typing}>{a.label}</button>
                      ))}
                    </div>
                  )}
                  {m.reply?.links && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {m.reply.links.map((l) => (
                        <Link key={l.href} href={l.href} className="btn btn-ghost btn-xs"><Icon name="chevL" size={11} /> {l.label}</Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
          {typing && (
            <div className="flex gap-2.5 items-center">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--deep)] text-teal-300 shrink-0"><Icon name="bot" size={14} /></span>
              <div className="bubble-bot flex items-center gap-1.5 py-3.5">
                <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[var(--line)] p-3.5 bg-[var(--surface)]">
          <div className="flex gap-1.5 flex-wrap mb-2.5">
            {QUICK.map((q) => (
              <button key={q} className="chip chip-brand hover:bg-[#cfe9e3] transition cursor-pointer !py-1" onClick={() => ask(q)} disabled={typing}>{q}</button>
            ))}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <input className="input flex-1" placeholder="اكتب أمرك بالعربية… مثال: «كم خسرنا من الغياب؟»" value={input} onChange={(e) => setInput(e.target.value)} />
            <button className="btn btn-primary" type="submit" disabled={typing || !input.trim()}>
              <Icon name="send" size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}