import { db } from "@/db";
import { storeSettings, orders, dailyDeals } from "@/db/schema";
import { and, eq, lte, sql } from "drizzle-orm";
import { isWithinHours } from "@/lib/schedule";

export type Settings = typeof storeSettings.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Deal = typeof dailyDeals.$inferSelect;

export const STORE_NAME = "ابو حبيبة - للمشويات";

export async function getSettings(): Promise<Settings> {
  const rows = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
  if (rows[0]) return rows[0];
  await db.insert(storeSettings).values({ id: 1 }).onConflictDoNothing();
  const again = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
  return again[0];
}

export async function softDeleteArchivedOrders(): Promise<number> {
  const res = await db
    .update(orders)
    .set({ isDeletedFromArchive: true, updatedAt: new Date() })
    .where(and(eq(orders.isArchived, true), eq(orders.isDeletedFromArchive, false)))
    .returning({ id: orders.id });
  return res.length;
}

export async function setOpenState(open: boolean, current?: Settings): Promise<Settings> {
  const s = current || (await getSettings());
  if (s.isOpen === open) return s;
  const [row] = await db
    .update(storeSettings)
    .set({ isOpen: open, updatedAt: new Date() })
    .where(eq(storeSettings.id, 1))
    .returning();
  if (s.isOpen && !open) await softDeleteArchivedOrders();
  return row;
}

/** Evaluates the auto schedule and applies any open/close transition. */
export async function evaluateSchedule(): Promise<Settings> {
  const s = await getSettings();
  if (!s.autoScheduleEnabled) return s;
  const should = isWithinHours(s.openTime, s.closeTime, s.scheduleTimezone);
  if (should !== s.isOpen) return setOpenState(should, s);
  return s;
}

export async function archiveExpiredDeals(): Promise<void> {
  const now = new Date();
  await db
    .update(dailyDeals)
    .set({ isArchived: true, archiveReason: "expired", archivedAt: now, updatedAt: now })
    .where(and(eq(dailyDeals.isArchived, false), lte(dailyDeals.expiresAt, now)));
}

export async function getActiveDeals(): Promise<Deal[]> {
  await archiveExpiredDeals();
  return db
    .select()
    .from(dailyDeals)
    .where(eq(dailyDeals.isArchived, false))
    .orderBy(sql`${dailyDeals.createdAt} desc`);
}

export function publicDeal(d: Deal) {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    imageUrl: d.imageUrl,
    price: d.price,
    originalPrice: d.originalPrice,
    expiresAt: d.expiresAt,
  };
}

export function publicSettings(s: Settings) {
  return {
    storeName: STORE_NAME,
    isOpen: s.isOpen,
    openTime: s.openTime,
    closeTime: s.closeTime,
    customerNote: s.customerNote,
    deliveryFee: s.deliveryFee,
    transferNumber: s.transferNumber,
    supportNumber: s.supportNumber,
    autoScheduleEnabled: s.autoScheduleEnabled,
    timezone: s.scheduleTimezone,
    currency: "ج.م",
  };
}

export function adminSettings(s: Settings) {
  return {
    ...publicSettings(s),
    scheduleCountry: s.scheduleCountry,
    scheduleCity: s.scheduleCity,
    scheduleTimezone: s.scheduleTimezone,
    profitResetAt: s.profitResetAt,
    updatedAt: s.updatedAt,
  };
}
