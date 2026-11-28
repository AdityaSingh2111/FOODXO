-- 00001_extensions_and_enums.sql
-- Enables required PostgreSQL extensions and defines authoritative domain enums
-- aligned 1:1 with src/lib/domain/state-machines.ts and SYSTEM_SPEC.md.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Application RBAC roles (stored in user_roles; never sourced from user_metadata).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.user_role AS ENUM (
      'customer',
      'chef',
      'admin',
      'delivery_operator'
    );
  END IF;
END
$$;

-- State-machine actors including automated system transitions.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'state_machine_actor' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.state_machine_actor AS ENUM (
      'customer',
      'chef',
      'admin',
      'delivery_operator',
      'system'
    );
  END IF;
END
$$;

-- Order lifecycle statuses (must remain 1:1 with ORDER_STATUSES).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.order_status AS ENUM (
      'awaiting_payment',
      'placed',
      'accepted',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery',
      'delivered',
      'completed',
      'rejected',
      'cancelled',
      'delivery_failed',
      'expired'
    );
  END IF;
END
$$;

-- Payment rails (Stage-1 manual UPI vs. dormant Stage-2 automated gateway).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method_type' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.payment_method_type AS ENUM (
      'manual_upi',
      'gateway'
    );
  END IF;
END
$$;

-- Stage-1 Manual UPI verification states (must remain 1:1 with MANUAL_UPI_PAYMENT_STATUSES).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'manual_upi_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.manual_upi_status AS ENUM (
      'initiated',
      'submitted',
      'under_review',
      'verified',
      'rejected',
      'expired'
    );
  END IF;
END
$$;

-- Manual four-state refund workflow (no automated refund states permitted).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'manual_refund_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.manual_refund_status AS ENUM (
      'requested',
      'approved',
      'processed',
      'rejected'
    );
  END IF;
END
$$;

-- Established 9-account chart for double-entry accounting (SYSTEM_SPEC.md Section F).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ledger_account_code' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.ledger_account_code AS ENUM (
      'PG_CLEARING',
      'PLATFORM_BANK',
      'KITCHEN_PAYABLE',
      'CUSTOMER_REFUND_PAYABLE',
      'TAX_PAYABLE',
      'PLATFORM_COMMISSION_REVENUE',
      'DELIVERY_FEE_REVENUE',
      'GATEWAY_FEE_EXPENSE',
      'PLATFORM_ABSORPTION_EXPENSE'
    );
  END IF;
END
$$;
