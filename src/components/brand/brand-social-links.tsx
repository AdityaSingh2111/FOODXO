// src/components/brand/brand-social-links.tsx
// Renders a "Follow us" prompt and colourful digital social profile icon links from brandConfig.urls.socials.
import { useId } from "react";

import { brandConfig, type BrandSocialLinks as BrandSocialLinksConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export interface BrandSocialLinksProps {
  /** Visible prompt shown before the social icons (pass `null` to hide). */
  readonly label?: string | null | undefined;
  /** Optional class override on the outer wrapper. */
  readonly className?: string | undefined;
}

interface SocialItem {
  readonly key: keyof BrandSocialLinksConfig;
  readonly label: string;
  readonly renderIcon: (igGradientId: string) => React.ReactNode;
}

const SOCIAL_ITEMS: readonly SocialItem[] = [
  {
    key: "instagram",
    label: "Instagram",
    renderIcon: (igGradientId) => (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <defs>
          <radialGradient id={igGradientId} cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="#fdf497" />
            <stop offset="5%" stopColor="#fdf497" />
            <stop offset="45%" stopColor="#fd5949" />
            <stop offset="60%" stopColor="#d6249f" />
            <stop offset="90%" stopColor="#285AEB" />
          </radialGradient>
        </defs>
        <rect width="22" height="22" x="1" y="1" rx="6" fill={`url(#${igGradientId})`} />
        <rect
          width="13"
          height="13"
          x="5.5"
          y="5.5"
          rx="3.75"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.7"
        />
        <circle cx="12" cy="12" r="3.1" fill="none" stroke="#ffffff" strokeWidth="1.7" />
        <circle cx="15.85" cy="8.15" r="1" fill="#ffffff" />
      </svg>
    ),
  },
  {
    key: "facebook",
    label: "Facebook",
    renderIcon: () => (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <circle cx="12" cy="12" r="11" fill="#1877F2" />
        <path
          fill="#ffffff"
          d="M15.725 15.17 16.215 12h-3.04V9.942c0-.867.425-1.712 1.787-1.712h1.383V5.533s-1.255-.214-2.455-.214c-2.505 0-4.142 1.518-4.142 4.267V12H7v3.17h2.748v7.664a10.977 10.977 0 0 0 3.427 0V15.17h2.55Z"
        />
      </svg>
    ),
  },
  {
    key: "pinterest",
    label: "Pinterest",
    renderIcon: () => (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <circle cx="12" cy="12" r="11" fill="#E60023" />
        <path
          fill="#ffffff"
          d="M12.24 5.5c-3.95 0-6.24 2.66-6.24 5.56 0 1.35.72 3.04 1.87 3.57.17.08.27.04.31-.12.03-.13.19-.76.26-1.06.02-.09.01-.17-.07-.26-.38-.46-.68-1.3-.68-2.09 0-2.02 1.53-3.98 4.14-3.98 2.25 0 3.83 1.53 3.83 3.72 0 2.48-1.26 4.19-2.89 4.19-.9 0-1.57-.74-1.36-1.66.26-1.09.76-2.26.76-3.05 0-.7-.38-1.29-1.16-1.29-.92 0-1.66.95-1.66 2.22 0 .81.27 1.36.27 1.36s-.91 3.85-1.08 4.57c-.27 1.15-.02 2.86.02 3.02.02.09.12.11.18.04.09-.12 1.19-1.76 1.5-2.94.1-.39.53-2.03.53-2.03.28.53 1.09.98 1.95.98 2.57 0 4.42-2.36 4.42-5.29 0-2.82-2.31-4.96-5.3-4.96Z"
        />
      </svg>
    ),
  },
  {
    key: "youtube",
    label: "YouTube",
    renderIcon: () => (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <rect width="22" height="16" x="1" y="4" rx="4.5" fill="#FF0000" />
        <path fill="#ffffff" d="M10 8.5v7l6-3.5-6-3.5Z" />
      </svg>
    ),
  },
  {
    key: "x",
    label: "X",
    renderIcon: () => (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M12 1 A11 11 0 1 0 12 23 A11 11 0 1 0 12 1 Z M15.88 6.5h2.11l-4.61 5.27 5.42 7.17h-4.24l-3.32-4.35-3.8 4.35H5.33l4.93-5.64L5.06 6.5h4.35l3 3.97 3.47-3.97Zm-.74 11.17h1.17L8.77 7.7H7.51l7.63 9.97Z"
        />
      </svg>
    ),
  },
] as const;

/**
 * Renders a "Follow us" prompt and configured colourful brand social links with minimum 44px touch targets.
 * Returns `null` when no social URLs are configured.
 */
export function BrandSocialLinks({ label = "Follow us", className }: BrandSocialLinksProps) {
  const igGradientId = useId();

  const configured = SOCIAL_ITEMS.flatMap((item) => {
    const href = brandConfig.urls.socials[item.key]?.trim();
    return href ? [{ ...item, href }] : [];
  });

  if (configured.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {label ? <span className="text-text-secondary mr-1 text-xs font-medium">{label}</span> : null}
      <ul
        aria-label={`${brandConfig.name} social links`}
        className="flex flex-wrap items-center gap-1"
      >
        {configured.map((item) => (
          <li key={item.key}>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Follow ${brandConfig.name} on ${item.label}`}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] items-center justify-center rounded-[var(--radius-md)] transition-transform duration-[var(--duration-fast)] hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transform-none"
            >
              {item.renderIcon(igGradientId)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
