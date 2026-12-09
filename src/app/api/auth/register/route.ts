import { NextResponse } from "next/server";
import { registerSchema } from "@/lib/auth-validation";
import {
  createSessionRecord,
  createUser,
  DatabasePersistenceError,
  DuplicateEmailError,
  findUserByEmail,
} from "@/lib/db";
import {
  hashPassword,
  isSameOriginRequest,
  setSessionCookie,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Cross-origin registration request rejected." },
        { status: 403 }
      );
    }

    const ip = getClientIp(request);
    const limit = checkRateLimit({
      key: `register:${ip}`,
      maxAttempts: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please try again in ${Math.ceil(
            limit.retryAfterSeconds / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const parsed = registerSchema.safeParse({
      fullName: body?.fullName ?? body?.name,
      email: body?.email,
      phone: body?.phone,
      password: body?.password,
      confirmPassword: body?.confirmPassword,
      acceptTerms: body?.acceptTerms,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message || "Invalid registration details.",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { fullName, email, phone, password } = parsed.data;

    const existing = await findUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await createUser({
      name: fullName,
      email,
      phone,
      passwordHash,
      role: "PASSENGER",
    });

    const sessionId = await createSessionRecord({
      userId: user.id,
      tokenVersion: 0,
      rememberMe: false,
    });

    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: "PASSENGER",
      sessionId,
      tokenVersion: 0,
      rememberMe: false,
      isDemo: false,
      departmentId: user.departmentId ?? null,
      depotId: user.depotId ?? null,
      responseTeamId: user.responseTeamId ?? null,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof DatabasePersistenceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 503 }
      );
    }
    console.error("[POST /api/auth/register] Error:", error);
    return NextResponse.json(
      { error: "Unexpected server error while creating your account." },
      { status: 500 }
    );
  }
}
