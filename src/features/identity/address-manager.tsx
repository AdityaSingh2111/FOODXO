// src/features/identity/address-manager.tsx
// Interactive saved customer delivery address manager supporting create, edit, and delete confirmations.
"use client";

import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  toast,
} from "@/components/ui";
import { AddressFormModal } from "@/features/identity/address-form-modal";
import { deleteAddressAction } from "@/server/actions/identity.actions";

import type { AddressView, LocalityOption } from "@/features/identity/address-form-modal";

export interface AddressManagerProps {
  /** Initial delivery addresses belonging to the signed-in user. */
  initialAddresses: readonly AddressView[];
  /** Active service localities for address creation/editing. */
  localities: readonly LocalityOption[];
}

/**
 * Displays saved customer delivery addresses with modal creation/editing and confirmation-gated deletion.
 */
export function AddressManager({ initialAddresses, localities }: AddressManagerProps) {
  const router = useRouter();
  const [addresses, setAddresses] = useState<readonly AddressView[]>(initialAddresses);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<AddressView | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AddressView | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const localityNameById = new Map(localities.map((loc) => [loc.id, loc.name] as const));

  function openCreateModal() {
    setEditingAddress(null);
    setModalOpen(true);
  }

  function openEditModal(address: AddressView) {
    setEditingAddress(address);
    setModalOpen(true);
  }

  function handleSaved(saved: AddressView) {
    setAddresses((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    router.refresh();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) {
      return;
    }

    setIsDeleting(true);
    try {
      const result = await deleteAddressAction(deleteTarget.id);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }

      setAddresses((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      toast.success("Address deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Unable to delete address right now.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            Saved delivery addresses
          </h1>
          <p className="text-text-secondary text-sm">
            Manage delivery addresses linked to active service localities.
          </p>
        </div>

        <Button
          type="button"
          size="lg"
          onClick={openCreateModal}
          disabled={localities.length === 0}
        >
          <Plus aria-hidden="true" className="size-4" />
          <span>Add address</span>
        </Button>
      </div>

      <section aria-labelledby="saved-addresses-list-heading">
        <h2 id="saved-addresses-list-heading" className="sr-only">
          Your address list
        </h2>
        {addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="No saved addresses yet"
            description="Add a delivery address inside an active service locality before placing your order."
            action={
              <Button
                type="button"
                size="md"
                onClick={openCreateModal}
                disabled={localities.length === 0}
              >
                Add your first address
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {addresses.map((address) => (
              <Card key={address.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">{address.label}</CardTitle>
                    <Badge variant="neutral">
                      {localityNameById.get(address.localityId) ?? "Active locality"}
                    </Badge>
                  </div>
                  <p className="text-text-primary text-sm font-medium">
                    {address.recipientName} · {address.recipientPhone}
                  </p>
                </CardHeader>

                <CardContent className="text-text-secondary space-y-1 text-sm">
                  <p>
                    {address.line1}
                    {address.line2 ? `, ${address.line2}` : ""}
                  </p>
                  <p>
                    Landmark: {address.landmark} · {address.pincode}
                  </p>
                </CardContent>

                <CardFooter className="border-border-subtle bg-surface justify-end gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => openEditModal(address)}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="md"
                    onClick={() => setDeleteTarget(address)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    <span>Delete</span>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>

      {modalOpen ? (
        <AddressFormModal
          key={editingAddress?.id ?? "new-address"}
          open={modalOpen}
          onOpenChange={setModalOpen}
          localities={localities}
          initialAddress={editingAddress}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
        title="Delete delivery address?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.label}" (${deleteTarget.line1}) from your saved addresses?`
            : undefined
        }
        confirmLabel="Delete address"
        tone="destructive"
        isLoading={isDeleting}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
    </div>
  );
}
