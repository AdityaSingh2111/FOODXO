// src/app/auth/layout.tsx
// Shared centered mobile-first shell for authentication and MFA routes.
import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

interface AuthLayoutProps {
  children: React.ReactNode;
}

/**
 * Provides a centered `<main>` landmark over a warm semantic backdrop from 360px mobile to desktop.
 */
export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="from-primary-subtle/60 via-bg to-bg flex min-h-screen w-full flex-col bg-gradient-to-b px-4 py-6 sm:py-10">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        {children}
      </main>
    </div>
  );
}
