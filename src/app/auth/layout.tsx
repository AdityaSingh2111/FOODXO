// src/app/auth/layout.tsx
// Shared centered mobile-first shell for authentication and MFA routes.
interface AuthLayoutProps {
  children: React.ReactNode;
}

/**
 * Provides a centered `<main>` landmark sized cleanly from 360px mobile to desktop viewports.
 */
export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="bg-bg mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}
