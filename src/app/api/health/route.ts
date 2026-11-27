import { NextResponse } from "next/server";
import { getStorageInfo } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const storage = await getStorageInfo();
    return NextResponse.json({
      ok: true,
      service: "buscare-api",
      storageMode: storage.mode,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
