import { NextRequest, NextResponse } from "next/server";
import { resetPasswordSchema } from "@/lib/auth-validation";
import {
  clearSessionCookie,
  hashPassword,
  isSameOriginRequest,
} from "@/lib/auth";
import {
  consumePasswordResetToken,
  inspectResetTokenStatus,
} from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") || "";
  if (!token || token.trim().length < 16) {
    return NextResponse.json(
      {
        valid: false,
        reason: "INVALID",
        error: "Password reset link is missing or malformed.",
      },
      { status: 400 }
    );
  }

  const status = await inspectResetTokenStatus(token);
  if (!status.valid) {
    const errorMap = {
      INVALID: "This password reset link is invalid.",
      EXPIRED: "This password reset link has expired (20-minute limit).",
      USED: "This password reset link has already been used.",
    };
    return NextResponse.json(
      {
        valid: false,
        reason: status.reason,
        error: errorMap[status.reason || "INVALID"],
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ valid: true }, { status: 200 });
}

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Cross-origin password reset request rejected." },
        { status: 403 }
      );
    }

    const ip = getClientIp(request);
    const limit = checkRateLimit({
      key: `reset:${ip}`,
      maxAttempts: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many password reset attempts. Please try again in ${Math.ceil(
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
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please provide a valid token and matching strong passwords.",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { token, password } = parsed.data;
    const newPasswordHash = await hashPassword(password);
    const result = await consumePasswordResetToken(token, newPasswordHash);

    if (!result.ok) {
      const errorMap = {
        INVALID: "This password reset link is invalid.",
        EXPIRED:
          "This password reset link has expired. Please request a new reset link.",
        USED: "This password reset link has already been used. Please request a new one if needed.",
      };
      return NextResponse.json(
        { error: errorMap[result.reason], reason: result.reason },
        { status: 400 }
      );
    }

    await clearSessionCookie();

    return NextResponse.json(
      {
        ok: true,
        message:
          "Your password has been reset successfully. Please sign in with your new password.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[POST /api/auth/reset-password] Error:", error);
    return NextResponse.json(
      { error: "Unable to reset password right now." },
      { status: 500 }
    );
  }
}
