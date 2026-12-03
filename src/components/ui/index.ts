// src/components/ui/index.ts
// Authoritative barrel export for shared UI primitives (Batch 1 + Batch 2 + Accordion).
export { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion";
export type { AccordionItemProps, AccordionProps } from "./accordion";

export { Badge, badgeVariants } from "./badge";
export type { BadgeProps } from "./badge";

export {
  BottomSheet,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetOverlay,
  BottomSheetPortal,
  BottomSheetTitle,
  BottomSheetTrigger,
} from "./bottom-sheet";
export type { BottomSheetContentProps } from "./bottom-sheet";

export { Button, buttonVariants } from "./button";
export type { ButtonProps } from "./button";

export { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";
export type {
  CardContentProps,
  CardDescriptionProps,
  CardFooterProps,
  CardHeaderProps,
  CardProps,
  CardTitleProps,
} from "./card";

export { Checkbox } from "./checkbox";
export type { CheckboxProps } from "./checkbox";

export { ConfirmDialog } from "./confirm-dialog";
export type { ConfirmDialogProps } from "./confirm-dialog";

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
export type { DialogContentProps } from "./dialog";

export { EmptyState } from "./empty-state";
export type { EmptyStateProps } from "./empty-state";

export { ErrorState } from "./error-state";
export type { ErrorStateProps } from "./error-state";

export { Input } from "./input";
export type { InputProps } from "./input";

export { LinkPendingOverlay, LinkPendingPulse, LinkPendingSpinner } from "./link-pending-indicator";
export type { LinkPendingIndicatorProps } from "./link-pending-indicator";

export { PendingActionLink } from "./pending-action-link";
export type { PendingActionLinkProps } from "./pending-action-link";

export { NavigationShell } from "./navigation-shell";
export type { NavigationItem, NavigationShellProps } from "./navigation-shell";

export { ResponsiveModal } from "./responsive-modal";
export type { ResponsiveModalProps } from "./responsive-modal";

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./select";
export type { SelectTriggerProps } from "./select";

export { Skeleton } from "./skeleton";
export type { SkeletonProps } from "./skeleton";

export { StatusIndicator, statusIndicatorVariants } from "./status-indicator";
export type { StatusIndicatorProps } from "./status-indicator";

export { SubmitButton } from "./submit-button";
export type { SubmitButtonProps } from "./submit-button";

export { Switch } from "./switch";
export type { SwitchProps } from "./switch";

export { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

export { Textarea } from "./textarea";
export type { TextareaProps } from "./textarea";

export { Toaster, toast } from "./toast";
export type { ToasterProps } from "./toast";

export { TurnstileWidget } from "./turnstile-widget";
export type { TurnstileWidgetProps } from "./turnstile-widget";
