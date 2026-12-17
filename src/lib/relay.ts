// WhatsApp order notification relay: message formatter, persistent queue with
// exponential retry, SSRF-safe receipt validation and webhook dispatch.
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { db } from "@/db";
import { relayQueue, relayEvents, orders } from "@/db/schema";
import { and, desc, eq, lte, ne, sql } from "drizzle-orm";
import { getSettings, type Order, type Settings } from "@/lib/store";

export const PAYMENT_LABELS: Record<string, string> = {
  vodafone: "فودافون كاش",
  instapay: "انستا باي",
  orange: "أورنج كاش",
  etisalat: "اتصالات كاش",
  cod: "الدفع عند الاستلام",
};

const BACKOFF = [10_000, 30_000, 90_000, 270_000];
const MAX_ATTEMPTS = 5;

export function normalizePhoneIntl(num: string, cc = "20"): string {
  let d = String(num || "")
    .replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 0x6f0))
    .replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("0")) return cc + d.slice(1);
  if (d.startsWith(cc) && d.length >= cc.length + 8) return d;
  return cc + d;
}

export function toJid(num: string, cc = "20"): string {
  const n = normalizePhoneIntl(num, cc);
  return n ? `${n}@s.whatsapp.net` : "";
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");

export function formatOrderMessage(o: Order): string {
  const pickup = o.fulfillmentType === "pickup";
  const lines: string[] = [];
  lines.push(`🔥 *طلب جديد #${o.orderCode}* 🔥`);
  lines.push("");
  lines.push(`🚚 *نوع الاستلام:* ${pickup ? "استلام من الفرع" : "توصيل"}`);
  lines.push(`👤 *الاسم:* ${o.customerName}`);
  lines.push(`📞 *الهاتف:* ${o.customerPhone}`);
  if (!pickup) lines.push(`📍 *العنوان:* ${o.deliveryAddress}`);
  lines.push("");
  lines.push("🧾 *الطلبات:*");
  for (const it of o.items) {
    lines.push(`• ${it.qty} × ${it.name} — ${fmt(it.unitPrice * it.qty)} ج.م`);
  }
  lines.push("");
  lines.push(`المجموع: ${fmt(o.subtotal)} ج.م`);
  if (!pickup) lines.push(`رسوم التوصيل: ${fmt(o.deliveryFee)} ج.م`);
  lines.push(`💰 *الإجمالي: ${fmt(o.grandTotal)} ج.م*`);
  lines.push("");
  lines.push(`💳 *طريقة الدفع:* ${PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod}`);
  if (o.paymentMethod !== "cod") {
    lines.push(`📲 *رقم المحفظة/الحساب المحوّل منه:* ${o.senderWalletPhone}`);
    lines.push(o.receiptImage ? "🧷 إيصال التحويل مرفق" : "⚠️ لا يوجد إيصال مرفق");
  }
  if (o.deliveryNotes) {
    lines.push("");
    lines.push(`📝 *ملاحظات:* ${o.deliveryNotes}`);
  }
  return lines.join("\n");
}

export async function logEvent(message: string, level = "info") {
  try {
    await db.insert(relayEvents).values({ message, level });
    await db.execute(
      sql`delete from relay_events where id not in (select id from relay_events order by id desc limit 200)`
    );
  } catch {}
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
    );
  }
  const l = ip.toLowerCase();
  return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:");
}

export async function isSafeHttpsUrl(u: string): Promise<boolean> {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (net.isIP(host)) return !isPrivateIp(host);
    const addrs = await dns.lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

const IMG_MIME = ["image/jpeg", "image/png", "image/webp"];
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

/** Validates a receipt (data URL or https URL). Returns the clean value or null when invalid. */
export async function validateReceipt(v: unknown): Promise<string | null> {
  if (typeof v !== "string" || !v) return null;
  const m = v.match(/^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (m) {
    if (!IMG_MIME.includes(m[1].toLowerCase())) return null;
    const bytes = Math.floor((m[2].length * 3) / 4);
    return bytes <= MAX_RECEIPT_BYTES ? v : null;
  }
  return (await isSafeHttpsUrl(v)) ? v : null;
}

export async function enqueueOrder(o: Order, s?: Settings, source = "internal"): Promise<boolean> {
  const st = s || (await getSettings());
  const recipient = normalizePhoneIntl(st.relayRecipient || st.supportNumber, st.relayCountryCode || "20");
  const res = await db
    .insert(relayQueue)
    .values({
      orderId: o.orderCode,
      recipient,
      message: formatOrderMessage(o),
      hasReceipt: !!o.receiptImage,
      source,
    })
    .onConflictDoNothing()
    .returning({ id: relayQueue.id });
  if (res.length) await logEvent(`تمت إضافة الطلب ${o.orderCode} إلى الطابور`);
  return res.length > 0;
}

export function relayConfigured(): boolean {
  return !!process.env.WHATSAPP_RELAY_URL;
}

async function dispatch(item: typeof relayQueue.$inferSelect): Promise<void> {
  const url = process.env.WHATSAPP_RELAY_URL;
  if (!url) throw new Error("no relay endpoint configured");
  let receipt: string | null = null;
  if (item.hasReceipt) {
    const [o] = await db.select({ r: orders.receiptImage }).from(orders).where(eq(orders.orderCode, item.orderId));
    receipt = o?.r || null;
  }
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-webhook-secret": process.env.WHATSAPP_RELAY_SECRET || "",
    },
    body: JSON.stringify({
      orderId: item.orderId,
      to: item.recipient,
      jid: item.recipient ? item.recipient + "@s.whatsapp.net" : "",
      message: item.message,
      caption: item.message,
      image: receipt,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("relay HTTP " + res.status);
}

export async function sendNow(orderId: string): Promise<{ ok: boolean; error?: string }> {
  const [item] = await db.select().from(relayQueue).where(eq(relayQueue.orderId, orderId));
  if (!item) return { ok: false, error: "not found" };
  await db.update(relayQueue).set({ status: "sending", updatedAt: new Date() }).where(eq(relayQueue.id, item.id));
  try {
    await dispatch(item);
    await db
      .update(relayQueue)
      .set({ status: "sent", sentAt: new Date(), updatedAt: new Date(), attempts: item.attempts + 1, lastError: null })
      .where(eq(relayQueue.id, item.id));
    await logEvent(`تم إرسال ${orderId}`);
    return { ok: true };
  } catch (e) {
    const attempts = item.attempts + 1;
    const delay = BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)];
    await db
      .update(relayQueue)
      .set({
        status: "failed",
        attempts,
        lastError: String((e as Error).message || e).slice(0, 300),
        nextAttemptAt: new Date(Date.now() + delay),
        updatedAt: new Date(),
      })
      .where(eq(relayQueue.id, item.id));
    await logEvent(`فشل إرسال ${orderId}: ${(e as Error).message}`, "error");
    return { ok: false, error: (e as Error).message };
  }
}

export async function markSent(orderId: string) {
  await db
    .update(relayQueue)
    .set({ status: "sent", sentAt: new Date(), updatedAt: new Date(), lastError: null })
    .where(eq(relayQueue.orderId, orderId));
  await logEvent(`تم تأكيد إرسال ${orderId} يدوياً عبر واتساب`);
}

let working = false;
export async function processQueue() {
  if (working || !relayConfigured()) return;
  working = true;
  try {
    const due = await db
      .select()
      .from(relayQueue)
      .where(
        and(
          ne(relayQueue.status, "sent"),
          lte(relayQueue.attempts, MAX_ATTEMPTS - 1),
          lte(relayQueue.nextAttemptAt, new Date())
        )
      )
      .limit(10);
    for (const it of due) {
      await sendNow(it.orderId);
      await new Promise((r) => setTimeout(r, 300));
    }
  } finally {
    working = false;
  }
}

export function waLink(item: { recipient: string; message: string }): string {
  return `https://wa.me/${item.recipient}?text=${encodeURIComponent(item.message)}`;
}

export async function relayState() {
  const queue = await db.select().from(relayQueue).orderBy(desc(relayQueue.id)).limit(200);
  const events = await db.select().from(relayEvents).orderBy(desc(relayEvents.id)).limit(50);
  const count = (st: string) => queue.filter((q) => q.status === st).length;
  return {
    mode: relayConfigured() ? "webhook" : "manual",
    stats: {
      total: queue.length,
      sent: count("sent"),
      pending: count("pending") + count("sending"),
      failed: count("failed"),
    },
    queue: queue.map((q) => ({
      id: q.id,
      orderId: q.orderId,
      status: q.status,
      attempts: q.attempts,
      lastError: q.lastError,
      hasReceipt: q.hasReceipt,
      source: q.source,
      recipient: q.recipient,
      createdAt: q.createdAt,
      sentAt: q.sentAt,
      waUrl: waLink(q),
      message: q.message,
    })),
    events,
  };
}

export function newSecret(): { secret: string; hash: string } {
  const secret = crypto.randomBytes(24).toString("hex");
  return { secret, hash: crypto.createHash("sha256").update(secret).digest("hex") };
}

export function verifySecret(given: string | null, hash: string | null): boolean {
  if (!given || !hash) return false;
  const h = crypto.createHash("sha256").update(given).digest("hex");
  const a = Buffer.from(h);
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
