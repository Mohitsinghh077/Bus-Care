import React from "react";
import { BusFront } from "lucide-react";

export function BusCareLogo({
  variant = "light",
  size = "md",
}: {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
}) {
  const iconBox =
    size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
      ? "h-11 w-11 rounded-xl"
      : "h-9 w-9 rounded-xl";

  const iconSize = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";

  const textSize =
    size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`${iconBox} bg-[#FF6B4A] flex items-center justify-center shadow-sm shadow-[#FF6B4A]/30`}
      >
        <BusFront className={`${iconSize} text-white`} strokeWidth={2.2} />
      </span>
      <span
        className={`${textSize} font-bold tracking-tight ${
          variant === "light" ? "text-white" : "text-[#101C35]"
        }`}
      >
        BusCare
      </span>
    </span>
  );
}
