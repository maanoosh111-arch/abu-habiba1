import { NextResponse } from "next/server";
import { db } from "@/db";
import { storeSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPin, sessionCookie, signSession } from "@/lib/auth";
import { getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await getSettings();
  if (process.env.CHEF_PIN || s.adminPinHash) {
    return NextResponse.json({ error: "تم إعداد الرمز مسبقاً" }, { status: 409 });
  }
  const body = await req.json().catch(() => ({}));
  const pin = String(body.pin || "");
  if (pin.length < 4) return NextResponse.json({ error: "الرمز يجب ألا يقل عن 4 أحرف" }, { status: 400 });
  await db.update(storeSettings).set({ adminPinHash: hashPin(pin) }).where(eq(storeSettings.id, 1));
  const token = signSession();
  const res = NextResponse.json({ ok: true, token });
  res.headers.append("set-cookie", sessionCookie(token));
  return res;
}
