// src/features/pwa/pwa-guide-instructions.tsx
// Device-tailored instruction views rendered inside PwaInstallGuideSheet.
"use client";

import {
  AppWindow,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Share,
  SquarePlus,
} from "lucide-react";

import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { triggerNativeInstall } from "@/lib/pwa/pwa-install-store";

import type { PwaInstallState } from "@/lib/pwa/pwa-install-store";

interface GuideStep {
  readonly number: number;
  readonly icon: React.ReactNode;
  readonly content: React.ReactNode;
}

function StepList({ steps }: { readonly steps: readonly GuideStep[] }) {
  return (
    <ol className="space-y-2.5">
      {steps.map((step) => (
        <li
          key={step.number}
          className="border-border-subtle bg-surface flex items-start gap-3 rounded-[var(--radius-lg)] border p-3"
        >
          <span
            aria-hidden="true"
            className="bg-primary-subtle text-primary font-display flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold"
          >
            {step.number}
          </span>
          <div className="text-text-primary flex min-w-0 flex-1 items-start gap-2 text-sm leading-snug">
            <span aria-hidden="true" className="text-primary mt-0.5 shrink-0">
              {step.icon}
            </span>
            <span>{step.content}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export interface PwaGuideInstructionsProps {
  readonly state: PwaInstallState;
  readonly copied: boolean;
  readonly onCopyLink: () => void;
}

/**
 * Renders the platform-specific installation flow for native Chromium prompts, iOS Safari,
 * iOS in-app WebViews, macOS Safari, and Desktop/Other browser fallbacks.
 */
export function PwaGuideInstructions({ state, copied, onCopyLink }: PwaGuideInstructionsProps) {
  if (state.hasNativePrompt) {
    return (
      <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--radius-xl)] border p-4">
        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          isLoading={state.isPrompting}
          onClick={() => void triggerNativeInstall()}
        >
          <Download aria-hidden="true" className="size-4" />
          <span>Install {brandConfig.name} Now</span>
        </Button>
        <p className="text-text-secondary text-center text-xs leading-relaxed">
          Adds an instant app icon with zero App Store download.
        </p>
      </div>
    );
  }

  if (state.platform === "ios-safari") {
    return (
      <StepList
        steps={[
          {
            number: 1,
            icon: <Share className="size-4" />,
            content: (
              <>
                Tap the <strong>Share</strong> icon in the Safari toolbar.
              </>
            ),
          },
          {
            number: 2,
            icon: <SquarePlus className="size-4" />,
            content: (
              <>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </>
            ),
          },
          {
            number: 3,
            icon: <CheckCircle2 className="size-4" />,
            content: (
              <>
                Keep <strong>Open as Web App</strong> on and tap <strong>Add</strong>.
              </>
            ),
          },
        ]}
      />
    );
  }

  if (state.platform === "ios-webview") {
    return (
      <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--radius-xl)] border p-4">
        <div className="flex items-start gap-2.5">
          <Compass aria-hidden="true" className="text-primary mt-0.5 size-5 shrink-0" />
          <p className="text-text-primary text-sm leading-snug">
            iPhone apps must be installed from <strong>Safari</strong> rather than an in-app
            browser.
          </p>
        </div>
        <Button type="button" variant="primary" size="md" className="w-full" onClick={onCopyLink}>
          {copied ? (
            <Check aria-hidden="true" className="size-4" />
          ) : (
            <Copy aria-hidden="true" className="size-4" />
          )}
          <span>Copy Link for Safari</span>
        </Button>
        {copied ? (
          <p role="status" className="text-success text-xs font-medium">
            Link copied — paste in Safari to install.
          </p>
        ) : null}
        <p className="text-text-secondary text-xs leading-relaxed">
          Open <strong>Safari</strong>, paste this link in the address bar, then tap{" "}
          <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
        </p>
      </div>
    );
  }

  if (state.platform === "macos-safari") {
    return (
      <StepList
        steps={[
          {
            number: 1,
            icon: <Share className="size-4" />,
            content: (
              <>
                Click <strong>Share</strong> (or <strong>File</strong>) in Safari&apos;s toolbar.
              </>
            ),
          },
          {
            number: 2,
            icon: <AppWindow className="size-4" />,
            content: (
              <>
                Select <strong>Add to Dock</strong> and confirm <strong>Add</strong>.
              </>
            ),
          },
        ]}
      />
    );
  }

  return (
    <div className="border-border-subtle bg-surface space-y-2 rounded-[var(--radius-xl)] border p-4">
      <div className="flex items-start gap-2.5">
        <Download aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
        <p className="text-text-primary text-sm leading-snug">
          Look for the <strong>Install</strong> icon in your browser&apos;s address bar, or open the
          browser menu and select <strong>Install app</strong> / <strong>Add to Home Screen</strong>
          .
        </p>
      </div>
    </div>
  );
}
