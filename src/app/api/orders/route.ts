import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { evaluateSchedule } from "@/lib/store";
import { createOrder, digits, publicOrder } from "@/lib/orders";
import { enqueueOrder, sendNow, relayConfigured } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const settings = await evaluateSchedule();
  if (!settings.isOpen) {
    return NextResponse.json(
      { error: "المطعم مغلق حالياً ولا يمكن استقبال الطلبات", closed: true },
      { status: 403 }
    );
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const { order, error } = await createOrder(body, settings);
  if (!order) return NextResponse.json({ error }, { status: 400 });
  try {
    await enqueueOrder(order, settings);
    if (relayConfigured()) sendNow(order.orderCode).catch(() => {});
  } catch {}
  return NextResponse.json({ order: publicOrder(order), supportNumber: settings.supportNumber }, { status: 201 });
}

export async function GET(req: Request) {
  await evaluateSchedule();
  const sp = new URL(req.url).searchParams;
  const codes = (sp.get("codes") || "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^ORD-\d+$/.test(c))
    .slice(0, 50);
  const phone = digits(sp.get("phone") || "");
  const conds = [];
  if (codes.length) conds.push(inArray(orders.orderCode, codes));
  if (phone.length >= 8) {
    conds.push(sql`right(regexp_replace(${orders.customerPhone}, '\D', '', 'g'), 9) = ${phone.slice(-9)}`);
  }
  if (!conds.length) return NextResponse.json({ orders: [] });
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.isDeletedFromArchive, false), or(...conds)))
    .orderBy(desc(orders.id))
    .limit(60);
  return NextResponse.json(
    { orders: rows.map(publicOrder) },
    { headers: { "cache-control": "no-store" } }
  );
}
