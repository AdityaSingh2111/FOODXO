// src/app/layout.tsx
// Root layout — framework-required Next.js App Router entry point.
// Loads Plus Jakarta Sans (--font-display) and Inter (--font-sans) and wires global PWA chrome.
import { Inter, Plus_Jakarta_Sans } from "next/font/google";

import { Toaster } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";
import { PwaRegister } from "@/features/pwa/pwa-register";

import "./globals.css";

import type { Metadata, Viewport } from "next";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  variable: "--font-display",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: {
    template: `%s | ${brandConfig.name}`,
    default: brandConfig.name,
  },
  description: brandConfig.description,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: brandConfig.shortName,
  },
};

export const viewport: Viewport = {
  themeColor: brandConfig.themeColor,
};

interface RootLayoutProps {
  children: React.ReactNode;
}

/**
 * Root HTML shell attaching font variables, PWA lifecycle hooks, and base surface typography.
 */
export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${inter.variable}`}>
      <body className="bg-bg text-text-primary min-h-screen font-sans antialiased">
        {children}
        <PwaInstallBanner />
        <PwaRegister />
        <Toaster />
      </body>
    </html>
  );
}
