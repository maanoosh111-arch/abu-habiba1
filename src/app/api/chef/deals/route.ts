import { NextResponse } from "next/server";
import { db } from "@/db";
import { dailyDeals } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { archiveExpiredDeals } from "@/lib/store";
import { validateReceipt } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  await archiveExpiredDeals();
  const all = await db.select().from(dailyDeals).orderBy(desc(dailyDeals.id)).limit(300);
  return NextResponse.json({
    active: all.filter((d) => !d.isArchived),
    archive: all.filter((d) => d.isArchived),
  });
}

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim();
  const description = String(b.description || "").trim();
  const price = Number(b.price);
  const originalPrice = Number(b.originalPrice);
  const hours = Number(b.durationHours);
  let image = String(b.imageUrl || "").trim();
  if (!name || !description || !image) return NextResponse.json({ error: "جميع الحقول مطلوبة" }, { status: 400 });
  if (!(price > 0) || !(originalPrice > price))
    return NextResponse.json({ error: "السعر الأصلي يجب أن يكون أكبر من سعر العرض" }, { status: 400 });
  if (!(hours >= 0.25 && hours <= 720))
    return NextResponse.json({ error: "المدة بين 0.25 و 720 ساعة" }, { status: 400 });
  if (image.startsWith("data:")) {
    const ok = await validateReceipt(image);
    if (!ok) return NextResponse.json({ error: "صورة غير صالحة" }, { status: 400 });
  } else if (!/^https?:\/\/\S+$/i.test(image)) {
    return NextResponse.json({ error: "رابط الصورة غير صالح" }, { status: 400 });
  }
  image = image.slice(0, 8_000_000);
  const [row] = await db
    .insert(dailyDeals)
    .values({
      name: name.slice(0, 120), description: description.slice(0, 500), imageUrl: image,
      price, originalPrice, durationHours: hours,
      expiresAt: new Date(Date.now() + hours * 3_600_000),
    })
    .returning();
  return NextResponse.json({ deal: row }, { status: 201 });
}

/** Clear the deals archive. */
export async function DELETE(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  await db.delete(dailyDeals).where(eq(dailyDeals.isArchived, true));
  return NextResponse.json({ ok: true });
}
