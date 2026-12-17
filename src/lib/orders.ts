import { db } from "@/db";
import { orders, type OrderItem } from "@/db/schema";
import { sql } from "drizzle-orm";
import { getCatalog } from "@/lib/sheets";
import { getActiveDeals, type Order, type Settings } from "@/lib/store";
import { validateReceipt } from "@/lib/relay";

export const digits = (s: string) =>
  String(s || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/\D/g, "");

export function publicOrder(o: Order) {
  return {
    orderCode: o.orderCode,
    status: o.status,
    rejectionReason: o.rejectionReason,
    fulfillmentType: o.fulfillmentType,
    paymentMethod: o.paymentMethod,
    items: o.items.map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice })),
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    grandTotal: o.grandTotal,
    createdAt: o.createdAt,
  };
}

const METHODS = ["vodafone", "instapay", "orange", "etisalat", "cod"];

type Input = {
  items?: { id?: string; qty?: number }[];
  fulfillmentType?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryNotes?: string;
  paymentMethod?: string;
  senderWalletPhone?: string;
  receiptImage?: string;
};

export async function createOrder(
  body: Input,
  settings: Settings
): Promise<{ order?: Order; error?: string }> {
  const name = String(body.customerName || "").trim();
  const phone = digits(body.customerPhone || "");
  const fulfillment = body.fulfillmentType === "pickup" ? "pickup" : "delivery";
  const method = String(body.paymentMethod || "cod");
  if (name.length < 2) return { error: "الاسم مطلوب (حرفان على الأقل)" };
  if (phone.length < 8) return { error: "رقم الهاتف غير صحيح" };
  if (!METHODS.includes(method)) return { error: "طريقة الدفع غير صحيحة" };
  const address = String(body.deliveryAddress || "").trim().slice(0, 500);
  if (fulfillment === "delivery" && address.length < 4) return { error: "العنوان مطلوب للتوصيل" };
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 60)
    return { error: "السلة فارغة" };

  let sender = "";
  let receipt: string | null = null;
  if (method !== "cod") {
    sender = digits(body.senderWalletPhone || "");
    if (sender.length < 8) return { error: "رقم المحفظة / حساب التحويل مطلوب" };
    receipt = await validateReceipt(body.receiptImage);
    if (!receipt) return { error: "صورة إيصال التحويل مطلوبة وغير صالحة" };
  }

  const [catalog, deals] = await Promise.all([getCatalog(), getActiveDeals()]);
  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  const dealById = new Map(deals.map((d) => [`deal-${d.id}`, d]));
  const merged = new Map<string, number>();
  for (const it of body.items) {
    const qty = Math.floor(Number(it.qty));
    if (!it.id || !(qty >= 1)) return { error: "كمية غير صحيحة" };
    merged.set(it.id, Math.min(99, (merged.get(it.id) || 0) + qty));
  }
  const items: OrderItem[] = [];
  for (const [id, qty] of merged) {
    const p = byId.get(id);
    if (p) {
      items.push({
        id, type: "product", name: p.name, category: p.category, qty,
        unitPrice: p.price, unitProfitSnapshot: p.profit, image: p.images[0] || "",
      });
      continue;
    }
    const d = dealById.get(id);
    if (d) {
      items.push({
        id, type: "deal", name: d.name, category: "عرض اليوم", qty,
        unitPrice: d.price, unitProfitSnapshot: 0, image: d.imageUrl,
      });
      continue;
    }
    return { error: "أحد المنتجات لم يعد متاحاً، يرجى تحديث الصفحة" };
  }
  const subtotal = items.reduce((a, i) => a + i.unitPrice * i.qty, 0);
  const deliveryFee = fulfillment === "delivery" ? settings.deliveryFee : 0;
  const totalProfit = items.reduce((a, i) => a + i.unitProfitSnapshot * i.qty, 0);

  const seq = await db.execute(sql`select nextval(pg_get_serial_sequence('orders','id')) as n`);
  const n = Number((seq.rows[0] as { n: string }).n);
  const code = `ORD-${1000 + n}`;
  const [row] = await db
    .insert(orders)
    .values({
      id: n,
      orderCode: code,
      fulfillmentType: fulfillment,
      customerName: name.slice(0, 120),
      customerPhone: phone,
      deliveryAddress: fulfillment === "pickup" ? "استلام من الفرع" : address,
      deliveryNotes: String(body.deliveryNotes || "").trim().slice(0, 600),
      paymentMethod: method,
      senderWalletPhone: sender,
      receiptImage: receipt,
      items,
      subtotal,
      deliveryFee,
      grandTotal: subtotal + deliveryFee,
      totalProfit,
    })
    .returning();
  return { order: row };
}
