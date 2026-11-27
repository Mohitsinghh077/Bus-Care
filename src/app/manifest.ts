import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BusCare – Smart Bus Breakdown & Emergency Assistance",
    short_name: "BusCare",
    description:
      "Offline-first public transportation SOS and emergency assistance platform.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#101C35",
    orientation: "portrait-primary",
    categories: ["navigation", "utilities", "safety"],
    icons: [
      {
        src: "/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
