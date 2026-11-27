import React from "react";
import Image from "next/image";

export function SosSideIllustration() {
  return (
    <div className="relative h-36 w-full overflow-hidden rounded-b-3xl">
      <Image
        src="/images/hero-wiesbaden.jpg"
        alt="Public transit bus in evening light"
        fill
        sizes="(max-width: 1024px) 100vw, 25vw"
        className="object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#101C35]/70 via-transparent to-[#FFF7ED]"
      />
    </div>
  );
}
