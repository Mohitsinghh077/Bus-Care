import nodemailer from "nodemailer";

export interface PasswordResetEmailResult {
  delivered: boolean;
  provider: "resend" | "smtp" | "dev-preview" | "unconfigured";
  devPreviewUrl?: string;
}

export function resolvePublicAppUrl(request?: Request): string {
  const explicit =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");

  if (explicit && explicit.trim()) {
    return explicit.trim().replace(/\/+$/, "");
  }

  if (request) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "https";
    const host =
      request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (host) {
      return `${proto}://${host}`.replace(/\/+$/, "");
    }
  }

  return "http://localhost:3000";
}

function buildResetEmailHtml(options: {
  recipientName: string;
  resetUrl: string;
  expiresMinutes: number;
}): { subject: string; html: string; text: string } {
  const subject = "BusCare Password Reset Instructions";
  const text = [
    `Hello ${options.recipientName},`,
    "",
    "We received a request to reset the password for your BusCare account.",
    `Reset link (valid for ${options.expiresMinutes} minutes):`,
    options.resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
    "",
    "— BusCare Public Transport Safety Team",
  ].join("\n");

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #f8fafc; padding: 24px; border-radius: 14px; border: 1px solid #e2e8f0;">
      <div style="background: #101C35; color: #ffffff; padding: 18px 22px; border-radius: 10px 10px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">Bus<span style="color: #FF6B4A;">Care</span> Security</h2>
      </div>
      <div style="background: #ffffff; padding: 24px 22px; border-radius: 0 0 10px 10px; color: #1e293b;">
        <p style="margin-top: 0;">Hello <strong>${options.recipientName}</strong>,</p>
        <p>We received a request to reset the password for your BusCare account. Click the button below to choose a new password:</p>
        <p style="margin: 24px 0;">
          <a href="${options.resetUrl}" style="display: inline-block; background: #FF6B4A; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 8px;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">This link expires in <strong>${options.expiresMinutes} minutes</strong> and can only be used once.</p>
        <p style="font-size: 12px; color: #64748b; word-break: break-all;">Or copy and paste this URL into your browser:<br />${options.resetUrl}</p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">If you did not request a password reset, no action is needed and your existing password remains unchanged.</p>
      </div>
    </div>
  `;

  return { subject, html, text };
}

export async function sendPasswordResetEmail(options: {
  toEmail: string;
  recipientName: string;
  rawToken: string;
  expiresMinutes: number;
  request?: Request;
}): Promise<PasswordResetEmailResult> {
  const baseUrl = resolvePublicAppUrl(options.request);
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(
    options.rawToken
  )}`;
  const { subject, html, text } = buildResetEmailHtml({
    recipientName: options.recipientName,
    resetUrl,
    expiresMinutes: options.expiresMinutes,
  });
  const fromEmail =
    process.env.EMAIL_FROM || "BusCare Safety <noreply@buscare.app>";

  // 1. Prefer Resend HTTP API when RESEND_API_KEY is configured
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [options.toEmail],
          subject,
          html,
          text,
        }),
      });
      if (res.ok) {
        return { delivered: true, provider: "resend" };
      }
      console.error("[Mailer] Resend API returned HTTP", res.status);
    } catch (err) {
      console.error("[Mailer] Resend delivery failed:", err);
    }
  }

  // 2. Fallback to Nodemailer SMTP when SMTP_* credentials are configured
  if (
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  ) {
    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const secure =
        process.env.SMTP_SECURE === "true" || port === 465;

      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: fromEmail,
        to: options.toEmail,
        subject,
        text,
        html,
      });

      return { delivered: true, provider: "smtp" };
    } catch (err) {
      console.error("[Mailer] SMTP delivery failed:", err);
    }
  }

  // 3. Development-only testing preview mode (never expose tokens in production)
  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[Mailer DEV PREVIEW] Password reset requested for ${options.toEmail}: ${resetUrl}`
    );
    return {
      delivered: false,
      provider: "dev-preview",
      devPreviewUrl: resetUrl,
    };
  }

  console.warn(
    "[Mailer] Password reset email could not be delivered: configure RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS."
  );
  return { delivered: false, provider: "unconfigured" };
}
