import {
  pgTable,
  serial,
  text,
  boolean,
  integer,
  doublePrecision,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";

export type OrderItem = {
  id: string;
  type: "product" | "deal";
  name: string;
  category: string;
  qty: number;
  unitPrice: number;
  unitProfitSnapshot: number;
  image: string;
};

export const storeSettings = pgTable("store_settings", {
  id: integer("id").primaryKey().default(1),
  isOpen: boolean("is_open").notNull().default(true),
  openTime: text("open_time").notNull().default("11:00 ص"),
  closeTime: text("close_time").notNull().default("04:00 ص"),
  autoScheduleEnabled: boolean("auto_schedule_enabled").notNull().default(false),
  scheduleCountry: text("schedule_country").notNull().default("EG"),
  scheduleCity: text("schedule_city").notNull().default("Africa/Cairo"),
  scheduleTimezone: text("schedule_timezone").notNull().default("Africa/Cairo"),
  customerNote: text("customer_note").notNull().default(""),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(20),
  transferNumber: text("transfer_number").notNull().default("0123456789"),
  supportNumber: text("support_number").notNull().default("0123456789"),
  profitResetAt: timestamp("profit_reset_at", { withTimezone: true }),
  adminPinHash: text("admin_pin_hash"),
  relaySender: text("relay_sender").notNull().default(""),
  relayRecipient: text("relay_recipient").notNull().default(""),
  relayCountryCode: text("relay_country_code").notNull().default("20"),
  relaySecretHash: text("relay_secret_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderCode: text("order_code").notNull().unique(),
  status: text("status").notNull().default("pending"),
  rejectionReason: text("rejection_reason"),
  isArchived: boolean("is_archived").notNull().default(false),
  isDeletedFromArchive: boolean("is_deleted_from_archive").notNull().default(false),
  isPaid: boolean("is_paid").notNull().default(false),
  fulfillmentType: text("fulfillment_type").notNull().default("delivery"),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  deliveryAddress: text("delivery_address").notNull().default(""),
  deliveryNotes: text("delivery_notes").notNull().default(""),
  paymentMethod: text("payment_method").notNull().default("cod"),
  senderWalletPhone: text("sender_wallet_phone").notNull().default(""),
  receiptImage: text("receipt_image"),
  items: jsonb("items").$type<OrderItem[]>().notNull(),
  subtotal: doublePrecision("subtotal").notNull().default(0),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  grandTotal: doublePrecision("grand_total").notNull().default(0),
  totalProfit: doublePrecision("total_profit").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const dailyDeals = pgTable("daily_deals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url").notNull(),
  price: doublePrecision("price").notNull(),
  originalPrice: doublePrecision("original_price").notNull(),
  durationHours: doublePrecision("duration_hours").notNull(),
  isArchived: boolean("is_archived").notNull().default(false),
  archiveReason: text("archive_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const relayQueue = pgTable("relay_queue", {
  id: serial("id").primaryKey(),
  orderId: text("order_id").notNull().unique(),
  recipient: text("recipient").notNull().default(""),
  message: text("message").notNull(),
  hasReceipt: boolean("has_receipt").notNull().default(false),
  receiptRef: text("receipt_ref"),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  source: text("source").notNull().default("internal"),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
});

export const relayEvents = pgTable("relay_events", {
  id: serial("id").primaryKey(),
  level: text("level").notNull().default("info"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
