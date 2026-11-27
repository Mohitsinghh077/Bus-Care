import React from "react";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";

export function HeroBusIllustration() {
  return (
    <div className="relative w-full h-[230px] sm:h-[310px] lg:h-[340px] select-none">
      {/* Seamless masked bus photograph blending directly into the navy-blue hero */}
      <div
        className="relative h-full w-full overflow-hidden"
        style={{
          maskImage:
            "radial-gradient(ellipse 88% 84% at 55% 50%, black 52%, transparent 98%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 88% 84% at 55% 50%, black 52%, transparent 98%)",
        }}
      >
        <Image
          src="/images/hero-ecitaro.jpg"
          alt="Modern public transit electric bus operating on city route"
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 50vw"
          className="object-cover object-center brightness-95 contrast-105"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B1733]/75 via-transparent to-[#0B1733]/35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B1733]/80 via-transparent to-[#0B1733]/35"
        />
      </div>

      {/* Floating Travel Safe Always badge (exact match to reference bottom-right) */}
      <div className="absolute bottom-3 right-2 sm:bottom-5 sm:right-4 inline-flex items-center gap-2.5 rounded-2xl bg-[#101C35]/85 backdrop-blur-md px-3.5 py-2.5 border border-white/15 shadow-2xl">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF6B4A] shadow-md shadow-[#FF6B4A]/35">
          <ShieldCheck className="h-5 w-5 text-white" />
        </span>
        <div className="leading-tight pr-0.5">
          <p className="text-xs sm:text-sm font-bold text-white">Travel Safe</p>
          <p className="text-[11px] font-medium text-slate-300">Always</p>
        </div>
      </div>
    </div>
  );
}
