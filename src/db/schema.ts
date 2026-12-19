import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  jsonb,
} from "drizzle-orm/pg-core";

/* ---------- أنواع مشتركة ---------- */

export interface ClinicSettings {
  remindersEnabled: boolean;
  reminderHoursBefore: number;
  autoBackfill: boolean;
  autoInvoice: boolean;
  depositRiskThreshold: number; // نسبة الخطر التي تستوجب عربوناً
  depositPercent: number; // نسبة العربون من قيمة الكشف
  overbookHighRisk: boolean;
  whatsappEnabled: boolean;
}

export const DEFAULT_SETTINGS: ClinicSettings = {
  remindersEnabled: true,
  reminderHoursBefore: 24,
  autoBackfill: true,
  autoInvoice: true,
  depositRiskThreshold: 55,
  depositPercent: 30,
  overbookHighRisk: false,
  whatsappEnabled: true,
};

export interface InvoiceItem {
  label: string;
  qty: number;
  price: number;
}

/* ---------- الجداول ---------- */

export const clinics = pgTable("clinics", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull().default("الرياض"),
  plan: text("plan").notNull().default("growth"), // solo | growth | network
  currency: text("currency").notNull().default("ر.س"),
  settings: jsonb("settings").$type<ClinicSettings>().notNull().default(DEFAULT_SETTINGS),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const doctors = pgTable("doctors", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  name: text("name").notNull(),
  specialty: text("specialty").notNull(),
  color: text("color").notNull().default("#0E8F7E"),
  fee: integer("fee").notNull().default(250),
  slotMinutes: integer("slot_minutes").notNull().default(30),
  workDays: jsonb("work_days").$type<number[]>().notNull().default([6, 0, 1, 2, 3, 4]),
  workStart: text("work_start").notNull().default("09:00"),
  workEnd: text("work_end").notNull().default("17:00"),
  active: boolean("active").notNull().default(true),
});

export const patients = pgTable("patients", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  gender: text("gender").notNull().default("ذكر"),
  birthYear: integer("birth_year").notNull().default(1990),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  notes: text("notes").notNull().default(""),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const appointments = pgTable("appointments", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  doctorId: integer("doctor_id").notNull(),
  patientId: integer("patient_id").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  time: text("time").notNull(), // HH:MM
  durationMin: integer("duration_min").notNull().default(30),
  kind: text("kind").notNull().default("كشف"),
  status: text("status").notNull().default("scheduled"), // scheduled | confirmed | completed | cancelled | no_show
  fee: integer("fee").notNull().default(250),
  depositPaid: integer("deposit_paid").notNull().default(0),
  reminder: text("reminder").notNull().default("none"), // none | sent | confirmed | declined
  source: text("source").notNull().default("هاتف"),
  cancelReason: text("cancel_reason"),
  notes: text("notes").notNull().default(""),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const waitlist = pgTable("waitlist", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  patientId: integer("patient_id").notNull(),
  doctorId: integer("doctor_id"),
  urgency: text("urgency").notNull().default("soon"), // urgent | soon | flexible
  days: jsonb("days").$type<number[]>().notNull().default([6, 0, 1, 2, 3, 4]),
  note: text("note").notNull().default(""),
  status: text("status").notNull().default("waiting"), // waiting | offered | booked | expired
  offerDate: text("offer_date"),
  offerTime: text("offer_time"),
  offerDoctorId: integer("offer_doctor_id"),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const invoices = pgTable("invoices", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  patientId: integer("patient_id").notNull(),
  appointmentId: integer("appointment_id"),
  number: text("number").notNull(),
  items: jsonb("items").$type<InvoiceItem[]>().notNull().default([]),
  total: integer("total").notNull().default(0),
  status: text("status").notNull().default("sent"), // draft | sent | paid | overdue
  method: text("method"),
  issuedAt: text("issued_at").notNull(),
  dueAt: text("due_at").notNull(),
  paidAt: text("paid_at"),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  patientId: integer("patient_id").notNull(),
  appointmentId: integer("appointment_id"),
  channel: text("channel").notNull().default("whatsapp"), // whatsapp | sms
  kind: text("kind").notNull().default("reminder"), // reminder | offer | reschedule | receipt | confirm | deposit
  body: text("body").notNull(),
  status: text("status").notNull().default("sent"), // sent | delivered | read | replied
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const records = pgTable("records", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  patientId: integer("patient_id").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("ملاحظة"), // تشخيص | وصفة | تحاليل | أشعة | ملاحظة
  body: text("body").notNull(),
  author: text("author").notNull().default("د. سارة الحربي"),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id").notNull(),
  kind: text("kind").notNull(), // recovery | reminder | reschedule | deposit | record_access | invoice | offer | noshow | record
  amount: integer("amount").notNull().default(0),
  patientId: integer("patient_id"),
  appointmentId: integer("appointment_id"),
  note: text("note").notNull(),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
});