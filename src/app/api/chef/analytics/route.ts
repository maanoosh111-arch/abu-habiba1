import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Finished orders (including ones removed from the archive) after the profit reset. */
export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const s = await getSettings();
  const conds = [eq(orders.status, "finished")];
  if (s.profitResetAt) conds.push(gte(orders.completedAt, s.profitResetAt));
  const rows = await db
    .select({
      id: orders.id, orderCode: orders.orderCode, customerName: orders.customerName,
      customerPhone: orders.customerPhone, fulfillmentType: orders.fulfillmentType,
      paymentMethod: orders.paymentMethod, deliveryAddress: orders.deliveryAddress,
      deliveryNotes: orders.deliveryNotes, items: orders.items, subtotal: orders.subtotal,
      deliveryFee: orders.deliveryFee, grandTotal: orders.grandTotal, totalProfit: orders.totalProfit,
      createdAt: orders.createdAt, completedAt: orders.completedAt,
    })
    .from(orders)
    .where(and(...conds))
    .orderBy(desc(orders.completedAt))
    .limit(5000);
  return NextResponse.json({ orders: rows, profitResetAt: s.profitResetAt });
}
