import { NextResponse } from "next/server";
import {
  checkEnvPin, checkPinHash, clearFails, clientIp, noteFail, rateLimited,
  requireAdmin, sessionCookie, signSession,
} from "@/lib/auth";
import { getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSettings();
  const needsSetup = !process.env.CHEF_PIN && !s.adminPinHash;
  return NextResponse.json({ authed: requireAdmin(req) === null, needsSetup });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (rateLimited(ip)) return NextResponse.json({ error: "محاولات كثيرة، حاول لاحقاً" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const pin = String(body.pin || "");
  const s = await getSettings();
  const ok = process.env.CHEF_PIN ? checkEnvPin(pin) : checkPinHash(pin, s.adminPinHash);
  if (!ok) {
    noteFail(ip);
    return NextResponse.json({ error: "الرمز غير صحيح" }, { status: 401 });
  }
  clearFails(ip);
  const token = signSession();
  const res = NextResponse.json({ ok: true, token });
  res.headers.append("set-cookie", sessionCookie(token));
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("set-cookie", sessionCookie("", true));
  return res;
}
