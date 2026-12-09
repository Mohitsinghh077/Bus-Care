import { NextResponse } from "next/server";
import { loginSchema } from "@/lib/auth-validation";
import {
  createSessionRecord,
  DatabasePersistenceError,
  findUserByEmail,
} from "@/lib/db";
import {
  isSameOriginRequest,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import {
  checkRateLimit,
  clearRateLimit,
  getClientIp,
} from "@/lib/rate-limit";
import { normalizeUserRole } from "@/lib/types";

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Cross-origin sign-in request rejected." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        { error: firstIssue?.message || "Please provide valid sign-in details." },
        { status: 400 }
      );
    }

    const { email, password, rememberMe } = parsed.data;
    const ip = getClientIp(request);
    const rateKey = `login:${ip}:${email}`;

    const limit = checkRateLimit({
      key: rateKey,
      maxAttempts: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Please wait ${Math.ceil(
            limit.retryAfterSeconds / 60
          )} minute(s) before trying again.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return NextResponse.json(
        {
          error:
            "No BusCare account was found for that email address. You can register a new passenger account below.",
        },
        { status: 401 }
      );
    }

    if (user.isActive === false) {
      return NextResponse.json(
        {
          error:
            "This account has been deactivated. Please contact your Transport Administrator.",
        },
        { status: 403 }
      );
    }

    if (user.isDemo && process.env.ENABLE_DEMO_LOGIN === "false") {
      return NextResponse.json(
        {
          error:
            "Development demo accounts are disabled in this production deployment.",
        },
        { status: 403 }
      );
    }

    const valid =
      (await verifyPassword(password, user.password)) ||
      (password !== password.trim() &&
        (await verifyPassword(password.trim(), user.password)));

    if (!valid) {
      return NextResponse.json(
        {
          error:
            "Incorrect password. Please double-check your password or use Forgot Password.",
        },
        { status: 401 }
      );
    }

    clearRateLimit(rateKey);

    const role = normalizeUserRole(user.role);
    const tokenVersion = user.tokenVersion ?? 0;
    const sessionId = await createSessionRecord({
      userId: user.id,
      tokenVersion,
      rememberMe,
    });

    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      role,
      sessionId,
      tokenVersion,
      rememberMe,
      isDemo: Boolean(user.isDemo),
      departmentId: user.departmentId ?? null,
      depotId: user.depotId ?? null,
      responseTeamId: user.responseTeamId ?? null,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone ?? null,
        role,
        isActive: true,
        isDemo: Boolean(user.isDemo),
        departmentId: user.departmentId ?? null,
        depotId: user.depotId ?? null,
        responseTeamId: user.responseTeamId ?? null,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    if (error instanceof DatabasePersistenceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 503 }
      );
    }
    console.error("[POST /api/auth/login] Error:", error);
    return NextResponse.json(
      {
        error:
          "Authentication service encountered an internal error. Please verify server database configuration.",
      },
      { status: 500 }
    );
  }
}
