import { NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/auth-validation";
import { createPasswordResetTokenRecord } from "@/lib/db";
import { isSameOriginRequest } from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Cross-origin password reset request rejected." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please enter a valid email address.",
        },
        { status: 400 }
      );
    }

    const { email } = parsed.data;
    const ip = getClientIp(request);

    const limit = checkRateLimit({
      key: `forgot:${ip}:${email}`,
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many password reset requests. Please try again in ${Math.ceil(
            limit.retryAfterSeconds / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const resetRecord = await createPasswordResetTokenRecord(email);
    let devPreviewUrl: string | undefined;
    let emailDeliveryMode: string = "generic";

    if (resetRecord) {
      const emailResult = await sendPasswordResetEmail({
        toEmail: resetRecord.user.email,
        recipientName: resetRecord.user.name,
        rawToken: resetRecord.rawToken,
        expiresMinutes: resetRecord.expiresMinutes,
        request,
      });
      emailDeliveryMode = emailResult.provider;

      // Development-only testing preview — NEVER returned in production
      if (
        process.env.NODE_ENV !== "production" &&
        emailResult.provider === "dev-preview" &&
        emailResult.devPreviewUrl
      ) {
        devPreviewUrl = emailResult.devPreviewUrl;
      }
    }

    const responsePayload: {
      message: string;
      devPreviewUrl?: string;
      devTestingMode?: boolean;
      emailConfigured?: boolean;
    } = {
      message:
        "If a BusCare account exists for that email address, password reset instructions have been sent.",
    };

    if (process.env.NODE_ENV !== "production" && devPreviewUrl) {
      responsePayload.devPreviewUrl = devPreviewUrl;
      responsePayload.devTestingMode = true;
    } else if (emailDeliveryMode === "unconfigured") {
      responsePayload.emailConfigured = false;
    }

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (error) {
    console.error("[POST /api/auth/forgot-password] Error:", error);
    return NextResponse.json(
      { error: "Unable to process password reset request right now." },
      { status: 500 }
    );
  }
}
