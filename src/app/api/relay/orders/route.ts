// External webhook: POST /887med-link999/api/orders (rewritten here).
import { NextResponse } from "next/server";
import { db } from "@/db";
import { relayQueue } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSettings } from "@/lib/store";
import { logEvent, normalizePhoneIntl, verifySecret, PAYMENT_LABELS } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await getSettings();
  const given = req.headers.get("x-webhook-secret");
  if (!verifySecret(given, s.relaySecretHash)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "invalid json" }, { status: 400 });
  const orderId = typeof b.orderId === "string" ? b.orderId.trim().slice(0, 40) : "";
  const customerName = typeof b.customerName === "string" ? b.customerName.trim().slice(0, 120) : "";
  const total = Number(b.total);
  const items = Array.isArray(b.items) ? b.items.slice(0, 80) : null;
  if (!orderId || !customerName || !items || !items.length || !Number.isFinite(total)) {
    return NextResponse.json({ error: "validation failed: orderId, customerName, items[], total required" }, { status: 422 });
  }
  const [dup] = await db.select({ id: relayQueue.id }).from(relayQueue).where(eq(relayQueue.orderId, orderId));
  if (dup) return NextResponse.json({ error: "duplicate orderId" }, { status: 409 });
  const lines = [`🔥 *طلب جديد #${orderId}* 🔥`, "", `👤 *الاسم:* ${customerName}`];
  if (b.phone) lines.push(`📞 *الهاتف:* ${String(b.phone).slice(0, 30)}`);
  if (b.address) lines.push(`📍 *العنوان:* ${String(b.address).slice(0, 300)}`);
  lines.push("", "🧾 *الطلبات:*");
  for (const it of items) {
    lines.push(`• ${Number(it.qty) || 1} × ${String(it.name || "").slice(0, 100)}${it.price ? " — " + it.price + " ج.م" : ""}`);
  }
  lines.push("", `💰 *الإجمالي: ${total} ج.م*`);
  if (b.paymentMethod) lines.push(`💳 *الدفع:* ${PAYMENT_LABELS[String(b.paymentMethod)] || String(b.paymentMethod).slice(0, 40)}`);
  if (b.notes) lines.push(`📝 *ملاحظات:* ${String(b.notes).slice(0, 400)}`);
  const recipient = normalizePhoneIntl(
    String(b.to || s.relayRecipient || s.supportNumber),
    s.relayCountryCode || "20"
  );
  await db.insert(relayQueue).values({ orderId, recipient, message: lines.join("\n"), source: "external" });
  await logEvent(`طلب خارجي ${orderId} تم قبوله`);
  return NextResponse.json({ accepted: true, orderId }, { status: 202 });
}
