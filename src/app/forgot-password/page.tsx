"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { BusCareLogo } from "@/components/ui/BusCareLogo";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [devPreviewUrl, setDevPreviewUrl] = useState<string | null>(null);
  const [emailUnconfigured, setEmailUnconfigured] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmittedMessage(null);
    setDevPreviewUrl(null);
    setEmailUnconfigured(false);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to send reset link right now.");
        setLoading(false);
        return;
      }

      setSubmittedMessage(
        data.message ||
          "If a BusCare account exists for that email address, password reset instructions have been sent."
      );
      if (data.devTestingMode && data.devPreviewUrl) {
        setDevPreviewUrl(data.devPreviewUrl);
      }
      if (data.emailConfigured === false) {
        setEmailUnconfigured(true);
      }
    } catch {
      setError("Network error while requesting password reset.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center mb-7">
          <Link href="/" className="inline-block">
            <BusCareLogo variant="dark" size="lg" />
          </Link>
          <h1 className="mt-5 text-2xl font-extrabold text-[#101C35]">
            Reset your password
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your registered email address and we will send a secure reset link
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 sm:p-8 border border-slate-200 shadow-xl shadow-slate-900/5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {submittedMessage ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  Check your email
                </div>
                <p className="text-xs leading-relaxed text-emerald-800">
                  {submittedMessage}
                </p>
              </div>

              {devPreviewUrl && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px] text-amber-800">
                    <ShieldCheck className="h-4 w-4" />
                    Development Email Testing Mode
                  </div>
                  <p className="leading-relaxed">
                    No SMTP or Resend credentials are configured in{" "}
                    <code>.env</code>. Use this local-only development link to
                    test resetting your password:
                  </p>
                  <Link
                    href={devPreviewUrl.replace(/^https?:\/\/[^/]+/, "")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#101C35] hover:bg-[#1a2c50] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Open Reset Password Page
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              {emailUnconfigured && !devPreviewUrl && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700">
                  Email delivery requires <code>RESEND_API_KEY</code> or SMTP
                  credentials in the server environment variables.
                </div>
              )}

              <Link
                href="/login"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 py-2.5 text-sm font-semibold text-[#101C35]"
              >
                <ArrowLeft className="h-4 w-4" />
                Return to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#101C35] hover:bg-[#1a2c50] disabled:opacity-60 py-3 text-sm font-semibold text-white shadow-md transition-colors cursor-pointer"
              >
                {loading ? "Sending Reset Link..." : "Send Reset Link"}
                <ArrowRight className="h-4 w-4" />
              </button>

              <div className="pt-2 text-center">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#101C35]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Sign In
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
