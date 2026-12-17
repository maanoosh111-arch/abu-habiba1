import { NextResponse } from "next/server";
import { db } from "@/db";
import { dailyDeals } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** End an active deal early. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  const now = new Date();
  const res = await db
    .update(dailyDeals)
    .set({ isArchived: true, archiveReason: "manual", archivedAt: now, updatedAt: now })
    .where(and(eq(dailyDeals.id, Number(id)), eq(dailyDeals.isArchived, false)))
    .returning({ id: dailyDeals.id });
  if (!res.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  await db.delete(dailyDeals).where(and(eq(dailyDeals.id, Number(id)), eq(dailyDeals.isArchived, true)));
  return NextResponse.json({ ok: true });
}
