import { NextResponse } from "next/server";
import { db } from "@/db";
import { relayQueue, storeSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import {
  logEvent, markSent, newSecret, normalizePhoneIntl, relayConfigured, relayState, sendNow, toJid, waLink,
} from "@/lib/relay";

export const dynamic = "force-dynamic";

async function fullState() {
  const s = await getSettings();
  const state = await relayState();
  const cc = s.relayCountryCode || "20";
  return {
    ...state,
    config: {
      sender: s.relaySender,
      recipient: s.relayRecipient,
      countryCode: cc,
      recipientJid: toJid(s.relayRecipient || s.supportNumber, cc),
      secretConfigured: !!s.relaySecretHash,
    },
    connection: relayConfigured() ? "connected" : "manual",
  };
}

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json(await fullState(), { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  switch (b.action) {
    case "send":
    case "retry": {
      const orderId = String(b.orderId || "");
      await db
        .update(relayQueue)
        .set({ status: "pending", nextAttemptAt: new Date(), attempts: 0, updatedAt: new Date() })
        .where(eq(relayQueue.orderId, orderId));
      if (relayConfigured()) {
        const r = await sendNow(orderId);
        return NextResponse.json(r);
      }
      const [q] = await db.select().from(relayQueue).where(eq(relayQueue.orderId, orderId));
      return NextResponse.json({ ok: !!q, manual: true, waUrl: q ? waLink(q) : null });
    }
    case "mark-sent":
      await markSent(String(b.orderId || ""));
      return NextResponse.json({ ok: true });
    case "config": {
      const clean = (v: unknown) => String(v || "").replace(/[^\d+]/g, "").slice(0, 20);
      await db
        .update(storeSettings)
        .set({
          relaySender: clean(b.sender),
          relayRecipient: clean(b.recipient),
          relayCountryCode: clean(b.countryCode).replace("+", "") || "20",
          updatedAt: new Date(),
        })
        .where(eq(storeSettings.id, 1));
      await logEvent("تم تحديث إعدادات الأرقام");
      return NextResponse.json(await fullState());
    }
    case "secret": {
      const { secret, hash } = newSecret();
      await db.update(storeSettings).set({ relaySecretHash: hash }).where(eq(storeSettings.id, 1));
      await logEvent("تم توليد مفتاح ويب هوك جديد");
      return NextResponse.json({ secret });
    }
    case "test": {
      const s = await getSettings();
      const to = normalizePhoneIntl(String(b.to || s.relayRecipient || s.supportNumber), s.relayCountryCode || "20");
      const message = String(b.message || "رسالة اختبار من نظام طلبات ابو حبيبة ✅").slice(0, 1000);
      if (!to) return NextResponse.json({ error: "رقم المستلم مطلوب" }, { status: 400 });
      const url = process.env.WHATSAPP_RELAY_URL;
      if (url) {
        try {
          const r = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json", "x-webhook-secret": process.env.WHATSAPP_RELAY_SECRET || "" },
            body: JSON.stringify({ orderId: "TEST", to, jid: to + "@s.whatsapp.net", message, image: null }),
            signal: AbortSignal.timeout(15000),
          });
          if (!r.ok) throw new Error("HTTP " + r.status);
          await logEvent(`رسالة اختبار أُرسلت إلى ${to}`);
          return NextResponse.json({ ok: true });
        } catch (e) {
          await logEvent(`فشل رسالة الاختبار: ${(e as Error).message}`, "error");
          return NextResponse.json({ error: (e as Error).message }, { status: 502 });
        }
      }
      return NextResponse.json({ ok: true, manual: true, waUrl: `https://wa.me/${to}?text=${encodeURIComponent(message)}` });
    }
    default:
      return NextResponse.json({ error: "bad action" }, { status: 400 });
  }
}
