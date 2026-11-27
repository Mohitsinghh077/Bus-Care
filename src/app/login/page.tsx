"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
  UserCog,
} from "lucide-react";
import { BusCareLogo } from "@/components/ui/BusCareLogo";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { getHomeRouteForRole, normalizeUserRole } from "@/lib/types";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get("redirect");
  const { showToast } = useBusCare();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: targetEmail.trim().toLowerCase(),
          password: targetPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid credentials.");
        setLoading(false);
        return;
      }

      showToast({
        type: "success",
        title: `Welcome back, ${data.user.name.split(" ")[0]}!`,
        message: "Signed in to BusCare.",
      });

      const role = normalizeUserRole(data.user.role);
      const destination = redirectTarget || getHomeRouteForRole(role);
      router.replace(destination);
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const formEmail = String(formData.get("email") || email);
    const formPassword = String(formData.get("password") || password);
    void submitCredentials(formEmail, formPassword);
  }

  const demoAccounts = [
    {
      label: "Passenger",
      email: "mohit@buscare.app",
      pass: "BusCare@123",
      icon: UserCheck,
      iconClass: "text-[#FF6B4A]",
    },
    {
      label: "Transport Officer",
      email: "officer@transport.buscare.app",
      pass: "Transport@123",
      icon: ShieldAlert,
      iconClass: "text-red-600",
    },
    {
      label: "Depot Manager",
      email: "depot.central@transport.buscare.app",
      pass: "Depot@123",
      icon: Building2,
      iconClass: "text-amber-600",
    },
    {
      label: "Response Team",
      email: "team.alpha@transport.buscare.app",
      pass: "Rescue@123",
      icon: Truck,
      iconClass: "text-sky-600",
    },
    {
      label: "Super Admin",
      email: "admin@buscare.app",
      pass: "Admin@123",
      icon: UserCog,
      iconClass: "text-emerald-600",
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-lg">
        <div className="text-center mb-7">
          <Link href="/" className="inline-block">
            <BusCareLogo variant="dark" size="lg" />
          </Link>
          <h1 className="mt-5 text-2xl font-extrabold text-[#101C35]">
            Sign in to your account
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Access Passenger SOS, Transport Department Portal, Depot, or Response Dispatch
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 sm:p-8 border border-slate-200 shadow-xl shadow-slate-900/5">
          {error && (
            <div className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Email Address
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
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#101C35] hover:bg-[#1a2c50] disabled:opacity-60 py-3 text-sm font-semibold text-white shadow-md transition-colors"
            >
              {loading ? "Signing in..." : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Role-Based Quick Demo Access */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="flex items-center justify-center gap-1.5 mb-3">
              <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                1-Click Role Demo Sign-In (Simulated Dept)
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {demoAccounts.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                      void submitCredentials(acc.email, acc.pass);
                    }}
                    className="flex items-center justify-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-[#101C35] transition-colors"
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${acc.iconClass}`} />
                    <span className="truncate">{acc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 text-center text-sm text-slate-600">
            New to BusCare?{" "}
            <Link
              href="/register"
              className="font-semibold text-[#FF6B4A] hover:underline"
            >
              Create a Passenger account
            </Link>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          In an immediate emergency?{" "}
          <Link href="/report" className="font-semibold text-[#EF4444] hover:underline">
            Submit an SOS without signing in →
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <LoginForm />
    </Suspense>
  );
}
