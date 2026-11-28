// src/server/data/database.types.ts
// Generated directly from the running local Supabase PostgreSQL schema via supabase gen types.
import "server-only";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      addresses: {
        Row: {
          created_at: string;
          id: string;
          is_default: boolean;
          label: string;
          landmark: string;
          line1: string;
          line2: string | null;
          locality_id: string;
          pincode: string;
          profile_id: string;
          recipient_name: string;
          recipient_phone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          label: string;
          landmark: string;
          line1: string;
          line2?: string | null;
          locality_id: string;
          pincode: string;
          profile_id: string;
          recipient_name: string;
          recipient_phone: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          landmark?: string;
          line1?: string;
          line2?: string | null;
          locality_id?: string;
          pincode?: string;
          profile_id?: string;
          recipient_name?: string;
          recipient_phone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "addresses_locality_id_fkey";
            columns: ["locality_id"];
            isOneToOne: false;
            referencedRelation: "localities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "addresses_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_role: string;
          created_at: string;
          entity_id: string;
          entity_type: string;
          id: string;
          ip_address: unknown;
          metadata: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_role: string;
          created_at?: string;
          entity_id: string;
          entity_type: string;
          id?: string;
          ip_address?: unknown;
          metadata?: NonNullable<Json>;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_role?: string;
          created_at?: string;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          ip_address?: unknown;
          metadata?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      chef_documents: {
        Row: {
          created_at: string;
          document_type: string;
          id: string;
          kitchen_id: string;
          review_notes: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          storage_path: string;
          updated_at: string;
          verification_status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          document_type: string;
          id?: string;
          kitchen_id: string;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          storage_path: string;
          updated_at?: string;
          verification_status?: string;
        };
        Update: {
          created_at?: string;
          document_type?: string;
          id?: string;
          kitchen_id?: string;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          storage_path?: string;
          updated_at?: string;
          verification_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chef_documents_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chef_documents_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          created_at: string;
          id: string;
          menu_schedule_item_id: string;
          movement_type: string;
          order_id: string;
          quantity_delta: number;
          reference_key: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          menu_schedule_item_id: string;
          movement_type: string;
          order_id: string;
          quantity_delta: number;
          reference_key: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          menu_schedule_item_id?: string;
          movement_type?: string;
          order_id?: string;
          quantity_delta?: number;
          reference_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_menu_schedule_item_id_fkey";
            columns: ["menu_schedule_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_schedule_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_counters: {
        Row: {
          financial_year: string;
          last_sequence: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          financial_year: string;
          last_sequence?: number;
          updated_at?: string;
        };
        Update: {
          financial_year?: string;
          last_sequence?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      kitchen_payout_adjustments: {
        Row: {
          amount_paise: number;
          created_at: string;
          created_by: string;
          id: string;
          kitchen_id: string;
          payout_id: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          created_by: string;
          id?: string;
          kitchen_id: string;
          payout_id: string;
          reason: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          kitchen_id?: string;
          payout_id?: string;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_payout_adjustments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_payout_adjustments_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_payout_adjustments_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "kitchen_payouts";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_payout_orders: {
        Row: {
          created_at: string;
          id: string;
          kitchen_net_paise: number;
          order_id: string;
          payout_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kitchen_net_paise: number;
          order_id: string;
          payout_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kitchen_net_paise?: number;
          order_id?: string;
          payout_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_payout_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_payout_orders_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "kitchen_payouts";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_payouts: {
        Row: {
          adjustments_paise: number;
          commission_paise: number;
          created_at: string;
          gross_paise: number;
          id: string;
          kitchen_id: string;
          net_payout_paise: number;
          paid_at: string | null;
          paid_by: string | null;
          period_end: string;
          period_start: string;
          status: string;
          updated_at: string;
          utr_reference: string | null;
        };
        ComputedFields: never;
        Insert: {
          adjustments_paise?: number;
          commission_paise: number;
          created_at?: string;
          gross_paise: number;
          id?: string;
          kitchen_id: string;
          net_payout_paise: number;
          paid_at?: string | null;
          paid_by?: string | null;
          period_end: string;
          period_start: string;
          status?: string;
          updated_at?: string;
          utr_reference?: string | null;
        };
        Update: {
          adjustments_paise?: number;
          commission_paise?: number;
          created_at?: string;
          gross_paise?: number;
          id?: string;
          kitchen_id?: string;
          net_payout_paise?: number;
          paid_at?: string | null;
          paid_by?: string | null;
          period_end?: string;
          period_start?: string;
          status?: string;
          updated_at?: string;
          utr_reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_payouts_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_payouts_paid_by_fkey";
            columns: ["paid_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchens: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          commission_bps: number;
          created_at: string;
          description: string;
          display_name: string;
          fssai_number: string | null;
          id: string;
          is_accepting_orders: boolean;
          locality_id: string;
          owner_profile_id: string;
          slug: string;
          status: string;
          suspension_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          commission_bps?: number;
          created_at?: string;
          description?: string;
          display_name: string;
          fssai_number?: string | null;
          id?: string;
          is_accepting_orders?: boolean;
          locality_id: string;
          owner_profile_id: string;
          slug: string;
          status?: string;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          commission_bps?: number;
          created_at?: string;
          description?: string;
          display_name?: string;
          fssai_number?: string | null;
          id?: string;
          is_accepting_orders?: boolean;
          locality_id?: string;
          owner_profile_id?: string;
          slug?: string;
          status?: string;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchens_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchens_locality_id_fkey";
            columns: ["locality_id"];
            isOneToOne: false;
            referencedRelation: "localities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchens_owner_profile_id_fkey";
            columns: ["owner_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ledger_entries: {
        Row: {
          account_code: Database["public"]["Enums"]["ledger_account_code"];
          amount_paise: number;
          created_at: string;
          direction: string;
          id: string;
          journal_id: string;
          kitchen_id: string | null;
          order_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_code: Database["public"]["Enums"]["ledger_account_code"];
          amount_paise: number;
          created_at?: string;
          direction: string;
          id?: string;
          journal_id: string;
          kitchen_id?: string | null;
          order_id?: string | null;
        };
        Update: {
          account_code?: Database["public"]["Enums"]["ledger_account_code"];
          amount_paise?: number;
          created_at?: string;
          direction?: string;
          id?: string;
          journal_id?: string;
          kitchen_id?: string | null;
          order_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ledger_entries_journal_id_fkey";
            columns: ["journal_id"];
            isOneToOne: false;
            referencedRelation: "ledger_journals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      ledger_journals: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          idempotency_key: string;
          reference_id: string;
          reference_type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description: string;
          id?: string;
          idempotency_key: string;
          reference_id: string;
          reference_type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          idempotency_key?: string;
          reference_id?: string;
          reference_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ledger_journals_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      localities: {
        Row: {
          city: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          pincodes: string[];
          slug: string;
          state_name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          pincodes?: string[];
          slug: string;
          state_name?: string;
          updated_at?: string;
        };
        Update: {
          city?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          pincodes?: string[];
          slug?: string;
          state_name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      menu_items: {
        Row: {
          allergen_tags: string[];
          base_price_paise: number;
          category: string;
          created_at: string;
          description: string;
          dietary_type: string;
          id: string;
          is_active: boolean;
          kitchen_id: string;
          name: string;
          packaging_fee_paise: number;
          photo_url: string | null;
          portion_description: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allergen_tags?: string[];
          base_price_paise: number;
          category: string;
          created_at?: string;
          description: string;
          dietary_type: string;
          id?: string;
          is_active?: boolean;
          kitchen_id: string;
          name: string;
          packaging_fee_paise?: number;
          photo_url?: string | null;
          portion_description: string;
          updated_at?: string;
        };
        Update: {
          allergen_tags?: string[];
          base_price_paise?: number;
          category?: string;
          created_at?: string;
          description?: string;
          dietary_type?: string;
          id?: string;
          is_active?: boolean;
          kitchen_id?: string;
          name?: string;
          packaging_fee_paise?: number;
          photo_url?: string | null;
          portion_description?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_items_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_schedule_items: {
        Row: {
          created_at: string;
          id: string;
          max_per_order: number;
          menu_item_id: string;
          override_price_paise: number | null;
          reserved_portions: number;
          schedule_id: string;
          sold_portions: number;
          total_portions: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          max_per_order: number;
          menu_item_id: string;
          override_price_paise?: number | null;
          reserved_portions?: number;
          schedule_id: string;
          sold_portions?: number;
          total_portions: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          max_per_order?: number;
          menu_item_id?: string;
          override_price_paise?: number | null;
          reserved_portions?: number;
          schedule_id?: string;
          sold_portions?: number;
          total_portions?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_schedule_items_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_schedule_items_schedule_id_fkey";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "menu_schedules";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_schedules: {
        Row: {
          created_at: string;
          delivery_window_end: string;
          delivery_window_start: string;
          id: string;
          kitchen_id: string;
          meal_slot: string;
          order_cutoff_at: string;
          service_date: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivery_window_end: string;
          delivery_window_start: string;
          id?: string;
          kitchen_id: string;
          meal_slot: string;
          order_cutoff_at: string;
          service_date: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          delivery_window_end?: string;
          delivery_window_start?: string;
          id?: string;
          kitchen_id?: string;
          meal_slot?: string;
          order_cutoff_at?: string;
          service_date?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_schedules_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_outbox: {
        Row: {
          attempts: number;
          channel: string;
          created_at: string;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          next_attempt_at: string;
          payload: NonNullable<Json>;
          recipient: string;
          sent_at: string | null;
          status: string;
          template_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          channel: string;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          last_error?: string | null;
          next_attempt_at?: string;
          payload?: NonNullable<Json>;
          recipient: string;
          sent_at?: string | null;
          status?: string;
          template_key: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          channel?: string;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          payload?: NonNullable<Json>;
          recipient?: string;
          sent_at?: string | null;
          status?: string;
          template_key?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          created_at: string;
          id: string;
          item_name_snapshot: string;
          line_total_paise: number;
          menu_item_id: string;
          menu_schedule_item_id: string;
          order_id: string;
          packaging_fee_paise: number;
          quantity: number;
          unit_price_paise: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          item_name_snapshot: string;
          line_total_paise: number;
          menu_item_id: string;
          menu_schedule_item_id: string;
          order_id: string;
          packaging_fee_paise?: number;
          quantity: number;
          unit_price_paise: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          item_name_snapshot?: string;
          line_total_paise?: number;
          menu_item_id?: string;
          menu_schedule_item_id?: string;
          order_id?: string;
          packaging_fee_paise?: number;
          quantity?: number;
          unit_price_paise?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_menu_schedule_item_id_fkey";
            columns: ["menu_schedule_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_schedule_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_state_transitions: {
        Row: {
          allowed_actor: Database["public"]["Enums"]["state_machine_actor"];
          from_status: Database["public"]["Enums"]["order_status"];
          to_status: Database["public"]["Enums"]["order_status"];
        };
        ComputedFields: never;
        Insert: {
          allowed_actor: Database["public"]["Enums"]["state_machine_actor"];
          from_status: Database["public"]["Enums"]["order_status"];
          to_status: Database["public"]["Enums"]["order_status"];
        };
        Update: {
          allowed_actor?: Database["public"]["Enums"]["state_machine_actor"];
          from_status?: Database["public"]["Enums"]["order_status"];
          to_status?: Database["public"]["Enums"]["order_status"];
        };
        Relationships: [];
      };
      order_status_history: {
        Row: {
          actor_id: string | null;
          actor_role: Database["public"]["Enums"]["state_machine_actor"];
          created_at: string;
          from_status: Database["public"]["Enums"]["order_status"] | null;
          id: string;
          order_id: string;
          reason: string | null;
          to_status: Database["public"]["Enums"]["order_status"];
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_role: Database["public"]["Enums"]["state_machine_actor"];
          created_at?: string;
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          id?: string;
          order_id: string;
          reason?: string | null;
          to_status: Database["public"]["Enums"]["order_status"];
        };
        Update: {
          actor_id?: string | null;
          actor_role?: Database["public"]["Enums"]["state_machine_actor"];
          created_at?: string;
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          id?: string;
          order_id?: string;
          reason?: string | null;
          to_status?: Database["public"]["Enums"]["order_status"];
        };
        Relationships: [
          {
            foreignKeyName: "order_status_history_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_status_history_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          accepted_at: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          completed_at: string | null;
          created_at: string;
          customer_id: string;
          delivery_address_snapshot: NonNullable<Json>;
          delivery_fee_paise: number;
          delivery_tax_paise: number;
          discount_paise: number;
          food_tax_paise: number;
          grand_total_paise: number;
          id: string;
          idempotency_key: string;
          invoice_number: string | null;
          kitchen_id: string;
          kitchen_net_paise: number;
          locality_id: string;
          order_number: string;
          packaging_fee_paise: number;
          placed_at: string | null;
          platform_fee_paise: number;
          schedule_id: string;
          status: Database["public"]["Enums"]["order_status"];
          subtotal_paise: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id: string;
          delivery_address_snapshot: NonNullable<Json>;
          delivery_fee_paise?: number;
          delivery_tax_paise?: number;
          discount_paise?: number;
          food_tax_paise?: number;
          grand_total_paise: number;
          id?: string;
          idempotency_key: string;
          invoice_number?: string | null;
          kitchen_id: string;
          kitchen_net_paise: number;
          locality_id: string;
          order_number: string;
          packaging_fee_paise?: number;
          placed_at?: string | null;
          platform_fee_paise?: number;
          schedule_id: string;
          status?: Database["public"]["Enums"]["order_status"];
          subtotal_paise: number;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id?: string;
          delivery_address_snapshot?: NonNullable<Json>;
          delivery_fee_paise?: number;
          delivery_tax_paise?: number;
          discount_paise?: number;
          food_tax_paise?: number;
          grand_total_paise?: number;
          id?: string;
          idempotency_key?: string;
          invoice_number?: string | null;
          kitchen_id?: string;
          kitchen_net_paise?: number;
          locality_id?: string;
          order_number?: string;
          packaging_fee_paise?: number;
          placed_at?: string | null;
          platform_fee_paise?: number;
          schedule_id?: string;
          status?: Database["public"]["Enums"]["order_status"];
          subtotal_paise?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_locality_id_fkey";
            columns: ["locality_id"];
            isOneToOne: false;
            referencedRelation: "localities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_schedule_id_fkey";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "menu_schedules";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_paise: number;
          created_at: string;
          expires_at: string | null;
          id: string;
          method_type: Database["public"]["Enums"]["payment_method_type"];
          order_id: string;
          provider_reference: string | null;
          status: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr: string | null;
          updated_at: string;
          utr_submitted_at: string | null;
          verification_claimed_at: string | null;
          verification_claimed_by: string | null;
          verification_note: string | null;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          method_type: Database["public"]["Enums"]["payment_method_type"];
          order_id: string;
          provider_reference?: string | null;
          status?: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr?: string | null;
          updated_at?: string;
          utr_submitted_at?: string | null;
          verification_claimed_at?: string | null;
          verification_claimed_by?: string | null;
          verification_note?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          method_type?: Database["public"]["Enums"]["payment_method_type"];
          order_id?: string;
          provider_reference?: string | null;
          status?: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr?: string | null;
          updated_at?: string;
          utr_submitted_at?: string | null;
          verification_claimed_at?: string | null;
          verification_claimed_by?: string | null;
          verification_note?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_verification_claimed_by_fkey";
            columns: ["verification_claimed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_verified_by_fkey";
            columns: ["verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          deletion_reason: string | null;
          deletion_requested_at: string | null;
          full_name: string;
          id: string;
          is_active: boolean;
          phone_e164: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deletion_reason?: string | null;
          deletion_requested_at?: string | null;
          full_name?: string;
          id: string;
          is_active?: boolean;
          phone_e164?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deletion_reason?: string | null;
          deletion_requested_at?: string | null;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          phone_e164?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          admin_notes: string | null;
          amount_paise: number;
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          external_refund_reference: string | null;
          id: string;
          idempotency_key: string;
          order_id: string;
          payment_id: string;
          processed_at: string | null;
          processed_by: string | null;
          reason_code: string;
          reason_note: string;
          requested_by: string;
          status: Database["public"]["Enums"]["manual_refund_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_notes?: string | null;
          amount_paise: number;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          external_refund_reference?: string | null;
          id?: string;
          idempotency_key: string;
          order_id: string;
          payment_id: string;
          processed_at?: string | null;
          processed_by?: string | null;
          reason_code: string;
          reason_note: string;
          requested_by: string;
          status?: Database["public"]["Enums"]["manual_refund_status"];
          updated_at?: string;
        };
        Update: {
          admin_notes?: string | null;
          amount_paise?: number;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          external_refund_reference?: string | null;
          id?: string;
          idempotency_key?: string;
          order_id?: string;
          payment_id?: string;
          processed_at?: string | null;
          processed_by?: string | null;
          reason_code?: string;
          reason_note?: string;
          requested_by?: string;
          status?: Database["public"]["Enums"]["manual_refund_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "refunds_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "refunds_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "refunds_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "refunds_processed_by_fkey";
            columns: ["processed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "refunds_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      runtime_config_versions: {
        Row: {
          change_reason: string;
          changed_at: string;
          changed_by: string | null;
          config_key: string;
          id: string;
          new_value: NonNullable<Json>;
          old_value: Json | null;
        };
        ComputedFields: never;
        Insert: {
          change_reason: string;
          changed_at?: string;
          changed_by?: string | null;
          config_key: string;
          id?: string;
          new_value: NonNullable<Json>;
          old_value?: Json | null;
        };
        Update: {
          change_reason?: string;
          changed_at?: string;
          changed_by?: string | null;
          config_key?: string;
          id?: string;
          new_value?: NonNullable<Json>;
          old_value?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "runtime_config_versions_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "runtime_config_versions_config_key_fkey";
            columns: ["config_key"];
            isOneToOne: false;
            referencedRelation: "runtime_configs";
            referencedColumns: ["key"];
          },
        ];
      };
      runtime_configs: {
        Row: {
          is_public: boolean;
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          is_public?: boolean;
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
        };
        Update: {
          is_public?: boolean;
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "runtime_configs_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          granted_at: string;
          granted_by: string | null;
          id: string;
          profile_id: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role: Database["public"]["Enums"]["user_role"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          profile_id: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          profile_id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_events: {
        Row: {
          created_at: string;
          event_id: string;
          event_type: string;
          id: string;
          payload: NonNullable<Json>;
          processed_at: string | null;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event_id: string;
          event_type: string;
          id?: string;
          payload: NonNullable<Json>;
          processed_at?: string | null;
          provider: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
          event_type?: string;
          id?: string;
          payload?: NonNullable<Json>;
          processed_at?: string | null;
          provider?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _get_runtime_config_bool: { Args: { p_default: boolean; p_key: string }; Returns: boolean };
      _get_runtime_config_int: { Args: { p_default: number; p_key: string }; Returns: number };
      has_active_role: {
        Args: { p_role: Database["public"]["Enums"]["user_role"] };
        Returns: boolean;
      };
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin_aal2: { Args: Record<PropertyKey, never>; Returns: boolean };
      next_invoice_number: { Args: { p_fy: string }; Returns: string };
      rpc_claim_outbox_notifications: {
        Args: { p_batch_limit?: number };
        Returns: {
          attempts: number;
          channel: string;
          created_at: string;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          next_attempt_at: string;
          payload: NonNullable<Json>;
          recipient: string;
          sent_at: string | null;
          status: string;
          template_key: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "notification_outbox";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      rpc_expire_unpaid_orders: { Args: { p_batch_limit?: number }; Returns: Json };
      rpc_manage_manual_refund: {
        Args: {
          p_action: string;
          p_admin_notes?: string;
          p_amount_paise?: number;
          p_external_refund_reference?: string;
          p_idempotency_key?: string;
          p_order_id?: string;
          p_reason_code?: string;
          p_reason_note?: string;
          p_refund_id?: string;
        };
        Returns: Json;
      };
      rpc_reserve_and_create_order: {
        Args: {
          p_address_id: string;
          p_idempotency_key: string;
          p_items: Json;
          p_kitchen_id: string;
          p_schedule_id: string;
        };
        Returns: Json;
      };
      rpc_submit_manual_upi_utr: { Args: { p_payment_id: string; p_utr: string }; Returns: Json };
      rpc_transition_order_status: {
        Args: {
          p_order_id: string;
          p_reason?: string;
          p_to_status: Database["public"]["Enums"]["order_status"];
        };
        Returns: Json;
      };
      rpc_verify_manual_upi_payment: {
        Args: {
          p_decision: Database["public"]["Enums"]["manual_upi_status"];
          p_note: string;
          p_payment_id: string;
        };
        Returns: Json;
      };
      show_limit: { Args: Record<PropertyKey, never>; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
    };
    Enums: {
      ledger_account_code:
        | "PG_CLEARING"
        | "PLATFORM_BANK"
        | "KITCHEN_PAYABLE"
        | "CUSTOMER_REFUND_PAYABLE"
        | "TAX_PAYABLE"
        | "PLATFORM_COMMISSION_REVENUE"
        | "DELIVERY_FEE_REVENUE"
        | "GATEWAY_FEE_EXPENSE"
        | "PLATFORM_ABSORPTION_EXPENSE";
      manual_refund_status: "requested" | "approved" | "processed" | "rejected";
      manual_upi_status:
        "initiated" | "submitted" | "under_review" | "verified" | "rejected" | "expired";
      order_status:
        | "awaiting_payment"
        | "placed"
        | "accepted"
        | "preparing"
        | "ready_for_pickup"
        | "out_for_delivery"
        | "delivered"
        | "completed"
        | "rejected"
        | "cancelled"
        | "delivery_failed"
        | "expired";
      payment_method_type: "manual_upi" | "gateway";
      state_machine_actor: "customer" | "chef" | "admin" | "delivery_operator" | "system";
      user_role: "customer" | "chef" | "admin" | "delivery_operator";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      ledger_account_code: [
        "PG_CLEARING",
        "PLATFORM_BANK",
        "KITCHEN_PAYABLE",
        "CUSTOMER_REFUND_PAYABLE",
        "TAX_PAYABLE",
        "PLATFORM_COMMISSION_REVENUE",
        "DELIVERY_FEE_REVENUE",
        "GATEWAY_FEE_EXPENSE",
        "PLATFORM_ABSORPTION_EXPENSE",
      ],
      manual_refund_status: ["requested", "approved", "processed", "rejected"],
      manual_upi_status: [
        "initiated",
        "submitted",
        "under_review",
        "verified",
        "rejected",
        "expired",
      ],
      order_status: [
        "awaiting_payment",
        "placed",
        "accepted",
        "preparing",
        "ready_for_pickup",
        "out_for_delivery",
        "delivered",
        "completed",
        "rejected",
        "cancelled",
        "delivery_failed",
        "expired",
      ],
      payment_method_type: ["manual_upi", "gateway"],
      state_machine_actor: ["customer", "chef", "admin", "delivery_operator", "system"],
      user_role: ["customer", "chef", "admin", "delivery_operator"],
    },
  },
} as const;
