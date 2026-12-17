import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders, relayQueue } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { evaluateSchedule, softDeleteArchivedOrders } from "@/lib/store";
import { waLink } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const settings = await evaluateSchedule();
  const rows = await db
    .select({
      id: orders.id, orderCode: orders.orderCode, status: orders.status,
      rejectionReason: orders.rejectionReason, isArchived: orders.isArchived,
      isPaid: orders.isPaid, fulfillmentType: orders.fulfillmentType,
      customerName: orders.customerName, customerPhone: orders.customerPhone,
      deliveryAddress: orders.deliveryAddress, deliveryNotes: orders.deliveryNotes,
      paymentMethod: orders.paymentMethod, senderWalletPhone: orders.senderWalletPhone,
      hasReceipt: sql<boolean>`${orders.receiptImage} is not null`,
      items: orders.items, subtotal: orders.subtotal, deliveryFee: orders.deliveryFee,
      grandTotal: orders.grandTotal, totalProfit: orders.totalProfit,
      createdAt: orders.createdAt, updatedAt: orders.updatedAt, completedAt: orders.completedAt,
    })
    .from(orders)
    .where(eq(orders.isDeletedFromArchive, false))
    .orderBy(desc(orders.id))
    .limit(1000);
  const q = await db.select().from(relayQueue);
  const qm = new Map(q.map((x) => [x.orderId, x]));
  return NextResponse.json(
    {
      orders: rows.map((o) => {
        const r = qm.get(o.orderCode);
        return {
          ...o,
          relay: r
            ? { status: r.status, attempts: r.attempts, lastError: r.lastError, waUrl: waLink(r) }
            : { status: "none" },
        };
      }),
      profitResetAt: settings.profitResetAt,
      serverTime: Date.now(),
    },
    { headers: { "cache-control": "no-store" } }
  );
}

/** Bulk soft-delete of archived orders: { ids: number[] } or { all: true } */
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  if (body.all) {
    const n = await softDeleteArchivedOrders();
    return NextResponse.json({ ok: true, deleted: n });
  }
  const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
  if (!ids.length) return NextResponse.json({ error: "no ids" }, { status: 400 });
  const res = await db.execute(
    sql`update orders set is_deleted_from_archive = true, updated_at = now()
        where is_archived = true and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`
  );
  return NextResponse.json({ ok: true, deleted: res.rowCount });
}
