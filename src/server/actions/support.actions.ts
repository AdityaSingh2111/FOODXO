// src/server/actions/support.actions.ts
// Server Actions for authenticated /support ticket creation, replies, and AAL2 Admin resolution.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  createSupportTicket,
  getAuthorizedSupportDeskData,
  replySupportTicket,
  updateSupportTicketStatus,
} from "@/server/domains/operations/support.service";

import type { SupportDeskContextView, SupportTicketView } from "@/lib/domain/support.types";
import type { AppResult } from "@/lib/errors/app-error";
import type { Tables } from "@/server/data/database.types";

/** Loads the authenticated caller's order/tiffin options and live support tickets. */
export async function getAuthorizedSupportDeskAction(): Promise<AppResult<SupportDeskContextView>> {
  return runServerAction(() => getAuthorizedSupportDeskData());
}

/** Creates a support ticket linked to an optional order/subscription and alerts Ops admins. */
export async function createSupportTicketAction(
  input: unknown
): Promise<AppResult<SupportTicketView>> {
  return runServerAction(async () => {
    const ticket = await createSupportTicket(input);
    revalidatePath(routes.public.support);
    revalidatePath(routes.admin.support);
    return ticket;
  });
}

/** Appends a message to an owned support ticket or as an AAL2 Ops admin. */
export async function replySupportTicketAction(
  input: unknown
): Promise<AppResult<Tables<"support_ticket_messages">>> {
  return runServerAction(async () => {
    const message = await replySupportTicket(input);
    revalidatePath(routes.public.support);
    revalidatePath(routes.admin.support);
    return message;
  });
}

/** Updates a support ticket resolution status (`in_progress`, `resolved`, `closed`) as AAL2 Admin. */
export async function updateSupportTicketStatusAction(
  input: unknown
): Promise<AppResult<Tables<"support_tickets">>> {
  return runServerAction(async () => {
    const updated = await updateSupportTicketStatus(input);
    revalidatePath(routes.admin.support);
    revalidatePath(routes.public.support);
    return updated;
  });
}
