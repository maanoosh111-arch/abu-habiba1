import { NextResponse } from "next/server";
import { db } from "@/db";
import { storeSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { adminSettings, evaluateSchedule, getSettings, setOpenState } from "@/lib/store";
import { parseTime } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const s = await evaluateSchedule();
  return NextResponse.json(adminSettings(s), { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const cur = await getSettings();
  const patch: Partial<typeof storeSettings.$inferInsert> = { updatedAt: new Date() };
  const str = (k: string, max = 400) => (typeof b[k] === "string" ? b[k].trim().slice(0, max) : undefined);

  for (const k of ["openTime", "closeTime"] as const) {
    const v = str(k, 30);
    if (v !== undefined) {
      if (parseTime(v) === null) return NextResponse.json({ error: "صيغة الوقت غير صحيحة" }, { status: 400 });
      patch[k] = v;
    }
  }
  for (const k of ["customerNote", "transferNumber", "supportNumber", "scheduleCountry", "scheduleCity"] as const) {
    const v = str(k);
    if (v !== undefined) patch[k] = v;
  }
  if (typeof b.scheduleTimezone === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: b.scheduleTimezone });
      patch.scheduleTimezone = b.scheduleTimezone;
    } catch {
      return NextResponse.json({ error: "منطقة زمنية غير صحيحة" }, { status: 400 });
    }
  }
  if (b.deliveryFee !== undefined) {
    const f = Number(b.deliveryFee);
    if (!(f >= 0 && f < 100000)) return NextResponse.json({ error: "رسوم التوصيل غير صحيحة" }, { status: 400 });
    patch.deliveryFee = f;
  }
  if (typeof b.autoScheduleEnabled === "boolean") patch.autoScheduleEnabled = b.autoScheduleEnabled;
  if (b.resetProfit === true) patch.profitResetAt = new Date();

  await db.update(storeSettings).set(patch).where(eq(storeSettings.id, 1));
  // Manual switch only applies when the auto-schedule is off.
  const autoOn = patch.autoScheduleEnabled ?? cur.autoScheduleEnabled;
  if (typeof b.isOpen === "boolean" && !autoOn) await setOpenState(b.isOpen);
  const s = await evaluateSchedule();
  return NextResponse.json(adminSettings(s));
}
