import { NextResponse } from "next/server";
import { getStorageDiagnostics } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const diag = await getStorageDiagnostics();
    return NextResponse.json({
      ok: true,
      service: "buscare-api",
      storageMode: diag.mode,
      persistent: diag.persistent,
      databaseConfigured: diag.databaseConfigured,
      ephemeralServerless: diag.ephemeralServerless,
      reason: diag.reason,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
