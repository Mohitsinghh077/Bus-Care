"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { BusCareLogo } from "@/components/ui/BusCareLogo";
import { useBusCare } from "@/components/providers/BusCareProvider";

export default function RegisterPage() {
  const router = useRouter();
  const { showToast } = useBusCare();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [ephemeralBlocked, setEphemeralBlocked] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.ephemeralServerless) {
          setEphemeralBlocked(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const passwordsMatch =
    confirmPassword.length === 0 || password === confirmPassword;

  function validateClient(): string | null {
    if (fullName.trim().length < 2) {
      return "Full name must be at least 2 characters long.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return "Please enter a valid email address.";
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) {
      return "Phone number must contain between 10 and 15 digits.";
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(password)) {
      return "Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, and 1 number.";
    }
    if (password !== confirmPassword) {
      return "Passwords do not match.";
    }
    if (!acceptTerms) {
      return "Please accept the Terms and Conditions to create an account.";
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validationError = validateClient();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
          confirmPassword,
          acceptTerms,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to create your account.");
        setLoading(false);
        return;
      }

      setSuccess("Account created! Redirecting to your Passenger Dashboard...");
      showToast({
        type: "success",
        title: "Account Created",
        message: "Welcome to BusCare! Your passenger dashboard is ready.",
      });
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error during registration. Please try again.");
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
            Create Passenger Account
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Track emergency SOS requests and dispatch progress on every journey
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 sm:p-8 border border-slate-200 shadow-xl shadow-slate-900/5">
          {ephemeralBlocked && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-medium text-amber-950">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-600 mt-0.5" />
              <div className="space-y-1.5">
                <p className="font-bold">
                  Cloud Database Required to Save New Accounts
                </p>
                <p className="leading-relaxed">
                  This deployment does not have a persistent PostgreSQL{" "}
                  <code className="font-mono font-semibold">DATABASE_URL</code>{" "}
                  configured in Vercel yet, so new accounts cannot be stored
                  permanently. Add a Neon or Supabase{" "}
                  <code className="font-mono font-semibold">DATABASE_URL</code>{" "}
                  in Vercel Environment Variables, or sign in with the Demo
                  Passenger account.
                </p>
                <Link
                  href="/login"
                  className="inline-block font-bold text-[#FF6B4A] hover:underline"
                >
                  Go to Demo Sign-In &rarr;
                </Link>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="fullName"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Full Name *
              </label>
              <div className="relative">
                <User className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="fullName"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Mohit Sharma"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Email Address *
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

            <div>
              <label
                htmlFor="phone"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Phone Number *
              </label>
              <div className="relative">
                <Phone className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Password *
              </label>
              <div className="relative">
                <Lock className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8+ chars (upper, lower, number)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-10 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? (
                    <EyeOff className="h-4.5 w-4.5" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Must contain at least 8 characters, 1 uppercase, 1 lowercase, and 1 digit.
              </p>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPass ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className={`w-full rounded-xl border bg-slate-50/70 pl-10 pr-10 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:outline-none focus:ring-2 ${
                    passwordsMatch
                      ? "border-slate-200 focus:border-[#FF6B4A] focus:ring-[#FF6B4A]/20"
                      : "border-red-300 focus:border-red-500 focus:ring-red-200"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle confirm password visibility"
                >
                  {showConfirmPass ? (
                    <EyeOff className="h-4.5 w-4.5" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>
              {!passwordsMatch && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  Passwords do not match.
                </p>
              )}
            </div>

            <div className="pt-1">
              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  id="acceptTerms"
                  name="acceptTerms"
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#FF6B4A] focus:ring-[#FF6B4A]"
                />
                <span>
                  I accept the BusCare Terms and Conditions and acknowledge that
                  accounts registered here have <strong>Passenger</strong> SOS
                  access.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading || ephemeralBlocked}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B4A] hover:bg-[#f05635] disabled:opacity-60 py-3 text-sm font-semibold text-white shadow-lg shadow-[#FF6B4A]/25 transition-colors cursor-pointer"
            >
              {loading ? "Creating Account..." : "Create Passenger Account"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              Department, depot, and response team accounts are provisioned only
              by a Super Admin.
            </span>
          </div>

          <div className="mt-5 text-center text-sm text-slate-600">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#101C35] hover:underline"
            >
              Sign in here
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
