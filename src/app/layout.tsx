// src/app/layout.tsx
// Root layout — framework-required Next.js App Router entry point.
// Loads Plus Jakarta Sans (--font-display) and Inter (--font-sans) and wires central brand metadata & PWA chrome.
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { preconnect } from "react-dom";

import { Toaster } from "@/components/ui/toast";
import { PUBLIC_MEDIA_CDN_ORIGIN, brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { getClientEnv } from "@/config/env.client";
import { appleStartupImages } from "@/config/pwa-splash-images";
import { AppLaunchSplash } from "@/features/pwa/app-launch-splash";
import { ChunkErrorRecovery } from "@/features/pwa/chunk-error-recovery";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";
import { PwaRegister } from "@/features/pwa/pwa-register";
import { buildPwaSplashBootScript } from "@/lib/pwa/pwa-splash-boot";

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
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

/**
 * Generates root HTML metadata dynamically from `brandConfig` (SEO, OpenGraph, favicon, and PWA icons).
 */
export function generateMetadata(): Metadata {
  const canonicalSiteUrl = getCanonicalSiteUrl();
  const ogImages = brandConfig.seo.openGraph.images.map((img) => ({
    url: img.url,
    width: img.width,
    height: img.height,
    alt: img.alt,
  }));

  return {
    metadataBase: new URL(canonicalSiteUrl),
    alternates: {
      canonical: "/",
    },
    title: {
      template: brandConfig.seo.titleTemplate,
      default: brandConfig.seo.defaultTitle,
    },
    description: brandConfig.seo.defaultDescription,
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: brandConfig.identity.icons.favicon, type: "image/x-icon" },
        { url: brandConfig.identity.logo.icon, type: "image/svg+xml" },
        { url: brandConfig.identity.icons.pwa192, sizes: "192x192", type: "image/png" },
        { url: brandConfig.identity.icons.pwa512, sizes: "512x512", type: "image/png" },
      ],
      apple: [
        {
          url: brandConfig.identity.icons.appleTouch,
          sizes: "180x180",
          type: "image/png",
        },
      ],
    },
    openGraph: {
      type: brandConfig.seo.openGraph.type,
      locale: brandConfig.seo.openGraph.locale,
      siteName: brandConfig.seo.openGraph.siteName,
      url: canonicalSiteUrl,
      title: brandConfig.seo.defaultTitle,
      description: brandConfig.seo.defaultDescription,
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: brandConfig.seo.defaultTitle,
      description: brandConfig.seo.defaultDescription,
      images: ogImages.map((img) => ({ url: img.url, alt: img.alt })),
    },
    appleWebApp: {
      capable: true,
      title: brandConfig.pwa.shortName,
      statusBarStyle: "default", // Ensures dark system status icons stay legible over the light app header surface
      startupImage: appleStartupImages,
    },
    other: {
      "apple-mobile-web-app-capable": "yes",
    },
  };
}

export const viewport: Viewport = {
  themeColor: brandConfig.theme.themeColor,
  viewportFit: "cover",
};

interface RootLayoutProps {
  children: React.ReactNode;
}

/**
 * Root HTML shell attaching font variables, PWA lifecycle hooks, and base surface typography.
 */
export default function RootLayout({ children }: RootLayoutProps) {
  preconnect(PUBLIC_MEDIA_CDN_ORIGIN);
  try {
    const supabaseUrl = getClientEnv().NEXT_PUBLIC_SUPABASE_URL;
    if (supabaseUrl) {
      const supabaseOrigin = new URL(supabaseUrl).origin;
      if (supabaseOrigin) {
        preconnect(supabaseOrigin);
      }
    }
  } catch {
    // Skip Supabase origin preconnect if client env is unconfigured during isolated static builds.
  }

  const pwaSplashBootScript = buildPwaSplashBootScript();

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${inter.variable}`}
    >
      <head>
        <script id="pwa-splash-boot" dangerouslySetInnerHTML={{ __html: pwaSplashBootScript }} />
      </head>
      <body
        suppressHydrationWarning
        className="bg-bg text-text-primary min-h-screen font-sans antialiased"
      >
        {children}
        <AppLaunchSplash />
        <PwaInstallBanner />
        <PwaRegister />
        <ChunkErrorRecovery />
        <Toaster />
      </body>
    </html>
  );
}
