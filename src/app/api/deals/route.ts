import { NextResponse } from "next/server";
import { getActiveDeals, publicDeal } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const deals = await getActiveDeals();
  return NextResponse.json(
    { deals: deals.map(publicDeal), now: Date.now() },
    { headers: { "cache-control": "no-store" } }
  );
}
