import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";
import { revokeSessionRecord } from "@/lib/db";

export async function POST() {
  const session = await getSessionUser();
  if (session?.sessionId) {
    await revokeSessionRecord(session.sessionId);
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
