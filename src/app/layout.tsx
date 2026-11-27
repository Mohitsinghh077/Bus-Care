import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BusCareProvider } from "@/components/providers/BusCareProvider";

export const metadata: Metadata = {
  title: {
    default: "BusCare – Smart Bus Breakdown & Emergency Assistance",
    template: "%s | BusCare",
  },
  description:
    "Offline-first public transportation emergency assistance platform. Report bus breakdowns, accidents, and medical emergencies anytime — even with zero internet connectivity.",
  applicationName: "BusCare",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BusCare",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icon-192x192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#101C35",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#F8FAFC] text-[#101C35] font-sans">
        <BusCareProvider>{children}</BusCareProvider>
      </body>
    </html>
  );
}
