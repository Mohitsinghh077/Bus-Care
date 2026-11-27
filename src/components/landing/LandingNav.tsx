"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { BusCareLogo } from "@/components/ui/BusCareLogo";
import { getHomeRouteForRole, type PublicUser } from "@/lib/types";

export function LandingNav({ user }: { user: PublicUser | null }) {
  const [open, setOpen] = useState(false);

  const links = [
    { label: "Home", href: "#home" },
    { label: "How It Works", href: "#how-it-works" },
    { label: "Features", href: "#features" },
    { label: "Safety", href: "#safety" },
  ];

  return (
    <header className="absolute inset-x-0 top-0 z-40">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link href="/" aria-label="BusCare Home">
          <BusCareLogo variant="light" />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Landing">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm font-medium text-slate-200/90 hover:text-white transition-colors"
            >
              {l.label}
            </a>
          ))}
        </nav>

        {/* Desktop CTAs */}
        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <Link
              href={getHomeRouteForRole(user.role)}
              className="inline-flex items-center gap-2 rounded-full bg-[#FF6B4A] hover:bg-[#f05635] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#FF6B4A]/30 transition-all"
            >
              {user.role === "TRANSPORT_OFFICER"
                ? "Transport Portal"
                : user.role === "DEPOT_MANAGER"
                ? "Depot Console"
                : user.role === "RESPONSE_TEAM"
                ? "Response Dispatch"
                : user.role === "SUPER_ADMIN"
                ? "Super Admin"
                : "Dashboard"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full border border-white/25 bg-white/10 backdrop-blur-sm hover:bg-white/15 px-5 py-2 text-sm font-semibold text-white transition-colors"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6B4A] hover:bg-[#f05635] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-[#FF6B4A]/30 transition-all"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Toggle */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="md:hidden rounded-xl border border-white/20 bg-white/10 p-2 text-white hover:bg-white/15"
          aria-label="Toggle menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Dropdown */}
      {open && (
        <div className="md:hidden mx-4 rounded-2xl border border-white/15 bg-[#101C35]/95 backdrop-blur-md px-4 py-4 space-y-3 shadow-2xl">
          <div className="flex flex-col gap-1.5">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white"
              >
                {l.label}
              </a>
            ))}
          </div>
          <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
            {user ? (
              <Link
                href={getHomeRouteForRole(user.role)}
                className="w-full text-center rounded-xl bg-[#FF6B4A] py-2.5 text-sm font-semibold text-white"
              >
                Open Portal
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="w-full text-center rounded-xl border border-white/20 py-2.5 text-sm font-semibold text-white"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="w-full text-center rounded-xl bg-[#FF6B4A] py-2.5 text-sm font-semibold text-white"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
