import React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Clock,
  WifiOff,
  RefreshCw,
  Siren,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Smartphone,
  Play,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { findUserById } from "@/lib/db";
import { LandingNav } from "@/components/landing/LandingNav";
import { HeroBusIllustration } from "@/components/illustrations/HeroBusIllustration";
import { BusCareLogo } from "@/components/ui/BusCareLogo";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionUser();
  const user = session ? await findUserById(session.userId, session) : null;

  const features = [
    {
      title: "One-Tap Emergency SOS",
      subtitle: "Get help instantly",
      description:
        "Dispatch structured breakdown, accident, or medical alerts with GPS coordinates in seconds.",
      icon: Siren,
      iconColor: "text-red-600",
      iconBg: "bg-red-50 border-red-100",
    },
    {
      title: "Offline-First Reporting",
      subtitle: "Works without internet",
      description:
        "Zero mobile signal on highways? Requests persist locally in IndexedDB and survive page refreshes.",
      icon: WifiOff,
      iconColor: "text-sky-600",
      iconBg: "bg-sky-50 border-sky-100",
    },
    {
      title: "Automatic Synchronization",
      subtitle: "Sync when online",
      description:
        "Background Sync and smart connectivity listeners upload queued reports the moment signal returns.",
      icon: RefreshCw,
      iconColor: "text-emerald-600",
      iconBg: "bg-emerald-50 border-emerald-100",
    },
    {
      title: "Incident Tracking",
      subtitle: "Track your reports",
      description:
        "Monitor every report from Pending to In Progress and Resolved with idempotent Incident IDs.",
      icon: MapPin,
      iconColor: "text-indigo-600",
      iconBg: "bg-indigo-50 border-indigo-100",
    },
  ];

  const steps = [
    {
      step: "01",
      title: "Report the breakdown",
      description:
        "Passengers or drivers enter the bus number, emergency type, and attach live GPS coordinates in one tap.",
      badge: "Under 20 seconds",
    },
    {
      step: "02",
      title: "Request gets saved securely",
      description:
        "Online requests reach dispatch immediately. Offline requests lock safely into local IndexedDB storage.",
      badge: "Zero data loss",
    },
    {
      step: "03",
      title: "Request syncs when internet returns",
      description:
        "Once connectivity recovers, BusCare transmits pending incidents automatically without duplicate alerts.",
      badge: "Idempotent sync",
    },
  ];

  return (
    <div id="home" className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#101C35]">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden bg-[#0A162E] text-white pt-20 pb-20 lg:pt-24 lg:pb-24">
        <LandingNav user={user} />

        {/* Full-bleed atmospheric photographic backdrop */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/images/frota-azul.jpg"
            alt=""
            fill
            sizes="100vw"
            className="object-cover object-right opacity-20 mix-blend-luminosity"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09142B] via-[#0E1E40]/95 to-[#153166]/80" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_30%,rgba(255,107,74,0.10),transparent_42%),radial-gradient(circle_at_80%_25%,rgba(59,130,246,0.22),transparent_50%)]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            {/* Hero Left */}
            <div className="lg:col-span-6 space-y-4">
              <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] xl:text-[3rem] font-extrabold tracking-tight leading-[1.12]">
                Every Journey
                <br />
                Deserves a{" "}
                <span className="text-[#FF6B4A] sm:whitespace-nowrap">
                  Safer Ride.
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-200/90 leading-relaxed max-w-lg">
                Report bus breakdowns and emergencies even in low-connectivity
                areas. Your safety, our priority.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/report"
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-2 rounded-full bg-[#FF6B4A] hover:bg-[#f05635] px-6 py-3 text-sm font-semibold text-white shadow-xl shadow-[#FF6B4A]/30 transition-all"
                >
                  Report an Emergency
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#features"
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 backdrop-blur-md hover:bg-white/15 px-6 py-3 text-sm font-semibold text-white transition-colors"
                >
                  Explore Features
                  <Play className="h-3.5 w-3.5 fill-current" />
                </a>
              </div>

              {/* Trust Indicators directly below CTAs */}
              <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 border border-white/15 text-[#FF6B4A]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                      24/7
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Emergency Reporting
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 border border-white/15 text-[#FF6B4A]">
                    <WifiOff className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                      Offline SOS
                    </p>
                    <p className="text-[11px] text-slate-300">Support</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 border border-white/15 text-[#FF6B4A]">
                    <RefreshCw className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                      Automatic Data
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Synchronization
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Hero Right Realistic Photograph */}
            <div className="lg:col-span-6">
              <HeroBusIllustration />
            </div>
          </div>
        </div>
      </section>

      {/* 4 FEATURE CARDS ROW */}
      <section id="features" className="relative z-10 -mt-12 pb-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="group rounded-2xl bg-white p-5 border border-slate-200/80 shadow-xl shadow-slate-900/5 hover:-translate-y-1 hover:shadow-2xl hover:border-slate-300/80 transition-all duration-200 text-center flex flex-col items-center"
                >
                  <div
                    className={`h-11 w-11 rounded-2xl border ${feat.iconBg} ${feat.iconColor} flex items-center justify-center mb-3 group-hover:scale-105 transition-transform`}
                  >
                    <Icon className="h-5.5 w-5.5" />
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-[#101C35]">
                    {feat.title}
                  </h2>
                  <p className="text-xs font-semibold text-[#FF6B4A] mt-0.5">
                    {feat.subtitle}
                  </p>
                  <p className="mt-2 text-xs text-slate-500 leading-relaxed line-clamp-2">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS SECTION */}
      <section id="how-it-works" className="py-14 bg-white border-y border-slate-200/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-block rounded-full bg-[#FF6B4A]/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#FF6B4A]">
              How It Works
            </span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-[#101C35]">
              Reliable SOS Dispatch, Even Without Signal
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Engineered for highway corridors, rural stretches, and tunnels
              where cellular connectivity drops when passengers need help most.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            {steps.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-7 flex flex-col justify-between hover:border-slate-300 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#101C35] text-sm font-bold text-white">
                      {item.step}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 border border-slate-200">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#101C35]">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SAFETY & ARCHITECTURE TRUST SECTION */}
      <section id="safety" className="py-14 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-[#101C35] text-white p-8 sm:p-12 shadow-2xl overflow-hidden relative">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  Safety-First Engineering
                </span>
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                  Built for Passenger Confidence &amp; Fleet Dispatchers
                </h2>
                <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl">
                  Every SOS submission receives a unique idempotent Incident ID,
                  persists across page reloads via IndexedDB, and supports
                  role-protected admin incident resolution.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {[
                    {
                      icon: CheckCircle2,
                      text: "Idempotent deduplication prevents repeat alerts",
                    },
                    {
                      icon: Lock,
                      text: "Hashed credentials & HTTP-only JWT sessions",
                    },
                    {
                      icon: Smartphone,
                      text: "Installable Progressive Web App (PWA)",
                    },
                    {
                      icon: MapPin,
                      text: "One-tap GPS capture with manual fallback",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.text}
                        className="flex items-start gap-2.5 text-sm text-slate-200"
                      >
                        <Icon className="h-4.5 w-4.5 text-[#FF6B4A] shrink-0 mt-0.5" />
                        <span>{item.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-6 space-y-4">
                <div className="overflow-hidden rounded-xl h-36 relative">
                  <Image
                    src="/images/hero-volvo.jpg"
                    alt="Modern highway coach fleet"
                    fill
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101C35]/80 to-transparent" />
                  <span className="absolute bottom-2.5 left-3 text-xs font-bold text-white">
                    BusCare Smart Fleet Protection
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Trigger an SOS immediately or sign in to explore the Passenger
                  Dashboard, Incident Tracking, and Fleet Admin Console.
                </p>
                <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
                  <Link
                    href="/report"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#EF4444] hover:bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-lg transition-colors"
                  >
                    <Siren className="h-4 w-4" />
                    Report an Emergency Now
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-[#101C35] hover:bg-slate-100 px-5 py-3 text-sm font-semibold transition-colors"
                  >
                    Sign In to Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="mt-auto border-t border-slate-200 bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <BusCareLogo variant="dark" size="sm" />
            <p className="mt-2 text-xs text-slate-500 max-w-sm">
              Smart Bus Breakdown &amp; Emergency Assistance PWA. Engineered for
              offline-first reliability across public transit networks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm font-medium text-slate-600">
            <Link href="/report" className="hover:text-[#101C35]">
              Report SOS
            </Link>
            <Link href="/dashboard" className="hover:text-[#101C35]">
              Dashboard
            </Link>
            <Link href="/incidents" className="hover:text-[#101C35]">
              Incidents
            </Link>
            <Link href="/transport/dashboard" className="hover:text-[#101C35]">
              Transport Portal
            </Link>
            <Link href="/admin" className="hover:text-[#101C35]">
              Admin Console
            </Link>
            <Link href="/login" className="hover:text-[#101C35]">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
