import { NextResponse } from "next/server";
import { evaluateSchedule, publicSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await evaluateSchedule();
  return NextResponse.json(publicSettings(s), { headers: { "cache-control": "no-store" } });
}
