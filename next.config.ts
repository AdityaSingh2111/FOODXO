// next.config.ts
// Next.js configuration for the Homemade Food Marketplace PWA.
// Applies defense-in-depth HTTP security headers across all routes with standalone deploy output.
import type { NextConfig } from "next";

function extractOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return null;
  }
}

function buildImageRemotePatterns(): NonNullable<
  NonNullable<NextConfig["images"]>["remotePatterns"]
> {
  const patterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [
    { protocol: "https", hostname: "media.foodxo.in", pathname: "/**" },
    { protocol: "https", hostname: "*.r2.dev", pathname: "/**" },
    { protocol: "https", hostname: "*.r2.cloudflarestorage.com", pathname: "/**" },
    { protocol: "https", hostname: "images.unsplash.com", pathname: "/**" },
    { protocol: "https", hostname: "*.supabase.co", pathname: "/**" },
  ];

  const seenHosts = new Set(patterns.map((entry) => entry.hostname));
  const envOrigins = [
    process.env.R2_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ];

  for (const rawUrl of envOrigins) {
    const origin = extractOrigin(rawUrl);
    if (!origin) continue;
    const parsed = new URL(origin);
    if (parsed.protocol === "https:" && !seenHosts.has(parsed.hostname)) {
      seenHosts.add(parsed.hostname);
      patterns.push({ protocol: "https", hostname: parsed.hostname, pathname: "/**" });
    }
  }

  if (process.env.NODE_ENV !== "production") {
    for (const devHost of ["127.0.0.1", "localhost"]) {
      patterns.push({ protocol: "http", hostname: devHost, port: "54321", pathname: "/**" });
    }
  }

  return patterns;
}

function buildContentSecurityPolicy(isProduction: boolean): string {
  const supabaseOrigin = extractOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseWsOrigin = supabaseOrigin
    ? supabaseOrigin.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:")
    : null;
  const r2PublicOrigin = extractOrigin(
    process.env.R2_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_R2_PUBLIC_URL
  );
  const r2AccountId = (process.env.R2_ACCOUNT_ID ?? process.env.CLOUDFLARE_R2_ACCOUNT_ID)?.trim();
  const r2UploadOrigin = r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : null;

  const imgSources = new Set<string>([
    "'self'",
    "data:",
    "blob:",
    "https://media.foodxo.in",
    "https://images.unsplash.com",
    "https://*.supabase.co",
    "https://*.r2.dev",
    "https://*.r2.cloudflarestorage.com",
    "https://tile.openstreetmap.org",
    "https://*.tile.openstreetmap.org",
    "https://checkout.razorpay.com",
    "https://cdn.razorpay.com",
  ]);
  const connectSources = new Set<string>([
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    "https://*.r2.cloudflarestorage.com",
    "https://*.r2.dev",
    "https://*.ingest.sentry.io",
    "https://challenges.cloudflare.com",
    "https://api.razorpay.com",
    "https://lumberjack.razorpay.com",
  ]);

  if (supabaseOrigin) {
    imgSources.add(supabaseOrigin);
    connectSources.add(supabaseOrigin);
  }
  if (supabaseWsOrigin) {
    connectSources.add(supabaseWsOrigin);
  }
  if (r2PublicOrigin) {
    imgSources.add(r2PublicOrigin);
    connectSources.add(r2PublicOrigin);
  }
  if (r2UploadOrigin) {
    connectSources.add(r2UploadOrigin);
  }
  if (!isProduction) {
    imgSources.add("http://127.0.0.1:54321");
    imgSources.add("http://localhost:54321");
    connectSources.add("http://127.0.0.1:54321");
    connectSources.add("ws://127.0.0.1:54321");
    connectSources.add("http://localhost:54321");
    connectSources.add("ws://localhost:54321");
  }

  const scriptSources = new Set<string>([
    "'self'",
    "'unsafe-inline'",
    ...(!isProduction ? ["'unsafe-eval'"] : []),
    "https://challenges.cloudflare.com",
    "https://checkout.razorpay.com",
    "https://cdn.razorpay.com",
  ]);
  const frameSources = new Set<string>([
    "'self'",
    "https://challenges.cloudflare.com",
    "https://checkout.razorpay.com",
    "https://api.razorpay.com",
  ]);

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    `script-src ${Array.from(scriptSources).join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `frame-src ${Array.from(frameSources).join(" ")}`,
    `img-src ${Array.from(imgSources).join(" ")}`,
    `connect-src ${Array.from(connectSources).join(" ")}`,
  ];

  if (isProduction) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

function parseWatchPollIntervalMs(): number | undefined {
  const raw = process.env.NEXT_WATCH_POLLING_MS?.trim();
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : undefined;
}

const isProduction = process.env.NODE_ENV === "production";
const watchPollIntervalMs = parseWatchPollIntervalMs();

const securityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self)",
  },
  {
    key: "Content-Security-Policy",
    value: buildContentSecurityPolicy(isProduction),
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const noIndexHeaders = [
  {
    key: "X-Robots-Tag",
    value: "noindex, nofollow",
  },
];

const NOINDEX_HEADER_SOURCES = [
  "/api/:path*",
  "/admin/:path*",
  "/chef/:path*",
  "/auth/:path*",
  "/checkout/:path*",
  "/orders/:path*",
  "/subscriptions/:path*",
  "/wallet/:path*",
  "/addresses/:path*",
  "/settings/:path*",
  "/notifications/:path*",
  "/partner/apply/:path*",
  "/offline/:path*",
] as const;

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  allowedDevOrigins: ["192.168.0.103", "localhost", "127.0.0.1"],
  // Opt-in polling for containerized bind mounts (e.g. Docker Desktop on Windows) where inotify events drop.
  ...(watchPollIntervalMs ? { watchOptions: { pollIntervalMs: watchPollIntervalMs } } : {}),
  experimental: {
    optimizePackageImports: ["lucide-react"],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    imageSizes: [32, 48, 64, 96, 128, 256, 384],
    deviceSizes: [360, 480, 640, 768, 1024, 1280, 1536],
    remotePatterns: buildImageRemotePatterns(),
  },
  async headers() {
    return [
      {
        // Apply hardened security headers across all application and API routes.
        source: "/(.*)",
        headers: securityHeaders,
      },
      ...NOINDEX_HEADER_SOURCES.map((source) => ({
        source,
        headers: noIndexHeaders,
      })),
      {
        // Service Worker must never be cached aggressively and allows root scope.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        // Serve Web App Manifest with explicit W3C MIME type.
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
