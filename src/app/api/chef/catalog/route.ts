import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getCatalog } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const force = new URL(req.url).searchParams.get("fresh") === "1";
  try {
    const c = await getCatalog(force);
    return NextResponse.json(c, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
