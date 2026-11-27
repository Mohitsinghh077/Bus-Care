import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";
import { findUserById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ user: null });
  }
  const user = await findUserById(session.userId, session);
  if (!user) {
    await clearSessionCookie();
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({ user });
}
