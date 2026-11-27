// src/app/layout.tsx
// Root layout — framework-required Next.js App Router entry point.
// Contains no product functionality; product layouts are deferred to feature prompts.
import type { Metadata } from "next";

import "@/styles/globals.css";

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

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
