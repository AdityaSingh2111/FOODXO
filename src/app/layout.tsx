// src/app/layout.tsx
// Root layout — framework-required Next.js App Router entry point.
// Loads Plus Jakarta Sans (--font-display) and Inter (--font-sans) via next/font/google.
import { Inter, Plus_Jakarta_Sans } from "next/font/google";

import { Toaster } from "@/components/ui";

import "./globals.css";

import type { Metadata } from "next";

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
    template: "%s | Homemade Food Marketplace",
    default: "Homemade Food Marketplace",
  },
  description: "Fresh homemade food from local home chefs.",
};

interface RootLayoutProps {
  children: React.ReactNode;
}

/**
 * Root HTML shell attaching font variables and base surface typography.
 */
export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${inter.variable}`}>
      <body className="bg-bg text-text-primary min-h-screen font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
