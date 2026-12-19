import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import Shell from "@/components/shell";
import { ensureReady } from "@/lib/queries";
import { PLAN_NAMES } from "@/lib/engine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "نبض — نظام تشغيل العيادات الذكية",
  description: "منصة إدارة العيادات التي تحوّل المواعيد الفائتة إلى إيرادات مستردة: تنبؤ الغياب، الملء التلقائي، العربون الذكي، ومساعد إداري ذكي.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const clinic = await ensureReady();
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Shell clinicName={clinic.name} city={clinic.city} planLabel={PLAN_NAMES[clinic.plan] ?? clinic.plan}>
          {children}
        </Shell>
      </body>
    </html>
  );
}