import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const oid = Number(id);
  const body = await req.json().catch(() => ({}));
  const now = new Date();
  let patch: Partial<typeof orders.$inferInsert>;
  switch (body.action) {
    case "start":
      patch = { status: "in_progress", updatedAt: now };
      break;
    case "finish":
      patch = { status: "finished", isPaid: true, completedAt: now, updatedAt: now };
      break;
    case "reject": {
      const reason = String(body.reason || "").trim();
      if (!reason) return NextResponse.json({ error: "سبب الرفض مطلوب" }, { status: 400 });
      patch = { status: "rejected", rejectionReason: reason.slice(0, 400), updatedAt: now };
      break;
    }
    case "archive":
      patch = { isArchived: true, updatedAt: now };
      break;
    case "unarchive":
      patch = { isArchived: false, updatedAt: now };
      break;
    default:
      return NextResponse.json({ error: "bad action" }, { status: 400 });
  }
  const [row] = await db.update(orders).set(patch).where(eq(orders.id, oid)).returning({ id: orders.id });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const res = await db
    .update(orders)
    .set({ isDeletedFromArchive: true, updatedAt: new Date() })
    .where(and(eq(orders.id, Number(id)), eq(orders.isArchived, true)))
    .returning({ id: orders.id });
  if (!res.length) return NextResponse.json({ error: "not found or not archived" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
