import { NextResponse } from "next/server";
import { getCatalog, toPublicProduct } from "@/lib/sheets";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const force = new URL(req.url).searchParams.get("fresh") === "1";
  try {
    const cat = await getCatalog(force);
    const finished = await db
      .select({ items: orders.items })
      .from(orders)
      .where(and(eq(orders.status, "finished")));
    const sold = new Map<string, number>();
    for (const o of finished) for (const i of o.items) sold.set(i.id, (sold.get(i.id) || 0) + i.qty);
    const best = [...cat.products]
      .sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0))
      .slice(0, 8)
      .map((p) => p.id);
    return NextResponse.json(
      {
        products: cat.products.map(toPublicProduct),
        categories: cat.categories,
        bestSellers: best,
        syncedAt: cat.syncedAt,
      },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (e) {
    return NextResponse.json({ error: "catalog_unavailable", detail: String(e) }, { status: 502 });
  }
}
