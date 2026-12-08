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
          latitude: number | null;
          line1: string;
          line2: string | null;
          locality_id: string;
          location: unknown;
          longitude: number | null;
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
          latitude?: number | null;
          line1: string;
          line2?: string | null;
          locality_id: string;
          location?: unknown;
          longitude?: number | null;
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
          latitude?: number | null;
          line1?: string;
          line2?: string | null;
          locality_id?: string;
          location?: unknown;
          longitude?: number | null;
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
        Relationships: [];
      };
      cart_drafts: {
        Row: {
          items: NonNullable<Json>;
          kitchen_id: string | null;
          meal_slot: string | null;
          promo_code: string | null;
          service_date: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          items?: NonNullable<Json>;
          kitchen_id?: string | null;
          meal_slot?: string | null;
          promo_code?: string | null;
          service_date?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          items?: NonNullable<Json>;
          kitchen_id?: string | null;
          meal_slot?: string | null;
          promo_code?: string | null;
          service_date?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cart_drafts_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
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
      chef_onboarding_applications: {
        Row: {
          address_line: string;
          admin_note: string | null;
          created_at: string;
          created_kitchen_id: string | null;
          cuisine_summary: string;
          date_of_birth: string | null;
          delivery_radius_km: number;
          fssai_number: string;
          gender: string | null;
          guidelines_accepted_at: string | null;
          guidelines_checklist: NonNullable<Json>;
          id: string;
          is_pure_veg: boolean;
          kitchen_name: string;
          kyc_doc_keys: NonNullable<Json>;
          latitude: number;
          legal_full_name: string | null;
          locality_id: string;
          longitude: number;
          private_phone: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_line: string;
          admin_note?: string | null;
          created_at?: string;
          created_kitchen_id?: string | null;
          cuisine_summary: string;
          date_of_birth?: string | null;
          delivery_radius_km?: number;
          fssai_number: string;
          gender?: string | null;
          guidelines_accepted_at?: string | null;
          guidelines_checklist: NonNullable<Json>;
          id?: string;
          is_pure_veg?: boolean;
          kitchen_name: string;
          kyc_doc_keys?: NonNullable<Json>;
          latitude: number;
          legal_full_name?: string | null;
          locality_id: string;
          longitude: number;
          private_phone?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          address_line?: string;
          admin_note?: string | null;
          created_at?: string;
          created_kitchen_id?: string | null;
          cuisine_summary?: string;
          date_of_birth?: string | null;
          delivery_radius_km?: number;
          fssai_number?: string;
          gender?: string | null;
          guidelines_accepted_at?: string | null;
          guidelines_checklist?: NonNullable<Json>;
          id?: string;
          is_pure_veg?: boolean;
          kitchen_name?: string;
          kyc_doc_keys?: NonNullable<Json>;
          latitude?: number;
          legal_full_name?: string | null;
          locality_id?: string;
          longitude?: number;
          private_phone?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chef_onboarding_applications_created_kitchen_id_fkey";
            columns: ["created_kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chef_onboarding_applications_locality_id_fkey";
            columns: ["locality_id"];
            isOneToOne: false;
            referencedRelation: "localities";
            referencedColumns: ["id"];
          },
        ];
      };
      chef_private_profiles: {
        Row: {
          created_at: string;
          date_of_birth: string;
          fssai_doc_key: string | null;
          fssai_verified_at: string | null;
          gender: string;
          kitchen_id: string | null;
          kitchen_photo_key: string | null;
          kyc_doc_key: string | null;
          kyc_verified_at: string | null;
          legal_full_name: string;
          private_phone: string;
          updated_at: string;
          user_id: string;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          date_of_birth: string;
          fssai_doc_key?: string | null;
          fssai_verified_at?: string | null;
          gender: string;
          kitchen_id?: string | null;
          kitchen_photo_key?: string | null;
          kyc_doc_key?: string | null;
          kyc_verified_at?: string | null;
          legal_full_name: string;
          private_phone: string;
          updated_at?: string;
          user_id: string;
          verified_by?: string | null;
        };
        Update: {
          created_at?: string;
          date_of_birth?: string;
          fssai_doc_key?: string | null;
          fssai_verified_at?: string | null;
          gender?: string;
          kitchen_id?: string | null;
          kitchen_photo_key?: string | null;
          kyc_doc_key?: string | null;
          kyc_verified_at?: string | null;
          legal_full_name?: string;
          private_phone?: string;
          updated_at?: string;
          user_id?: string;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "chef_private_profiles_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: true;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      chef_verification_requests: {
        Row: {
          admin_notes: string | null;
          cover_photo_approved: boolean | null;
          created_at: string;
          fssai_matched: boolean | null;
          id: string;
          kitchen_id: string;
          kyc_matched: boolean | null;
          proposed_date_of_birth: string | null;
          proposed_fssai_doc_key: string | null;
          proposed_gender: string | null;
          proposed_kitchen_photo_key: string | null;
          proposed_kyc_doc_key: string | null;
          proposed_legal_full_name: string | null;
          proposed_private_phone: string | null;
          publish_kitchen_photo: boolean;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_notes?: string | null;
          cover_photo_approved?: boolean | null;
          created_at?: string;
          fssai_matched?: boolean | null;
          id?: string;
          kitchen_id: string;
          kyc_matched?: boolean | null;
          proposed_date_of_birth?: string | null;
          proposed_fssai_doc_key?: string | null;
          proposed_gender?: string | null;
          proposed_kitchen_photo_key?: string | null;
          proposed_kyc_doc_key?: string | null;
          proposed_legal_full_name?: string | null;
          proposed_private_phone?: string | null;
          publish_kitchen_photo?: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          admin_notes?: string | null;
          cover_photo_approved?: boolean | null;
          created_at?: string;
          fssai_matched?: boolean | null;
          id?: string;
          kitchen_id?: string;
          kyc_matched?: boolean | null;
          proposed_date_of_birth?: string | null;
          proposed_fssai_doc_key?: string | null;
          proposed_gender?: string | null;
          proposed_kitchen_photo_key?: string | null;
          proposed_kyc_doc_key?: string | null;
          proposed_legal_full_name?: string | null;
          proposed_private_phone?: string | null;
          publish_kitchen_photo?: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chef_verification_requests_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      chef_vacations: {
        Row: {
          created_at: string;
          created_by: string;
          end_date: string;
          id: string;
          kitchen_id: string;
          reason: string | null;
          start_date: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          end_date: string;
          id?: string;
          kitchen_id: string;
          reason?: string | null;
          start_date: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          end_date?: string;
          id?: string;
          kitchen_id?: string;
          reason?: string | null;
          start_date?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chef_vacations_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_assignments: {
        Row: {
          created_at: string;
          external_tracking_id: string | null;
          id: string;
          mode: string;
          order_id: string;
          provider_name: string | null;
          rider_name: string | null;
          rider_phone_masked: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          external_tracking_id?: string | null;
          id?: string;
          mode?: string;
          order_id: string;
          provider_name?: string | null;
          rider_name?: string | null;
          rider_phone_masked?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          external_tracking_id?: string | null;
          id?: string;
          mode?: string;
          order_id?: string;
          provider_name?: string | null;
          rider_name?: string | null;
          rider_phone_masked?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_assignments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      favorite_kitchens: {
        Row: {
          created_at: string;
          kitchen_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kitchen_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          kitchen_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorite_kitchens_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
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
          notes: string | null;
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
          notes?: string | null;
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
          notes?: string | null;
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
      kitchen_payout_subscriptions: {
        Row: {
          created_at: string;
          id: string;
          kitchen_net_paise: number;
          payout_id: string;
          subscription_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kitchen_net_paise: number;
          payout_id: string;
          subscription_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kitchen_net_paise?: number;
          payout_id?: string;
          subscription_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_payout_subscriptions_payout_id_fkey";
            columns: ["payout_id"];
            isOneToOne: false;
            referencedRelation: "kitchen_payouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_payout_subscriptions_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: true;
            referencedRelation: "tiffin_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_reviews: {
        Row: {
          chef_replied_at: string | null;
          chef_reply: string | null;
          comment: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          is_hidden: boolean;
          kitchen_id: string;
          order_id: string;
          rating: number;
          tags: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          chef_replied_at?: string | null;
          chef_reply?: string | null;
          comment?: string | null;
          created_at?: string;
          customer_id: string;
          id?: string;
          is_hidden?: boolean;
          kitchen_id: string;
          order_id: string;
          rating: number;
          tags?: string[];
          updated_at?: string;
        };
        Update: {
          chef_replied_at?: string | null;
          chef_reply?: string | null;
          comment?: string | null;
          created_at?: string;
          customer_id?: string;
          id?: string;
          is_hidden?: boolean;
          kitchen_id?: string;
          order_id?: string;
          rating?: number;
          tags?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_reviews_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_reviews_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchens: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          avg_rating: number;
          commission_bps: number;
          cover_image_url: string | null;
          created_at: string;
          delivery_radius_km: number;
          description: string;
          display_name: string;
          fssai_number: string | null;
          id: string;
          is_accepting_orders: boolean;
          is_pure_veg: boolean;
          is_verified_chef: boolean;
          latitude: number | null;
          locality_id: string;
          location: unknown;
          longitude: number | null;
          owner_profile_id: string;
          reliability_score: number | null;
          review_count: number;
          slug: string;
          status: string;
          suspension_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          avg_rating?: number;
          commission_bps?: number;
          cover_image_url?: string | null;
          created_at?: string;
          delivery_radius_km?: number;
          description?: string;
          display_name: string;
          fssai_number?: string | null;
          id?: string;
          is_accepting_orders?: boolean;
          is_pure_veg?: boolean;
          is_verified_chef?: boolean;
          latitude?: number | null;
          locality_id: string;
          location?: unknown;
          longitude?: number | null;
          owner_profile_id: string;
          reliability_score?: number | null;
          review_count?: number;
          slug: string;
          status?: string;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          avg_rating?: number;
          commission_bps?: number;
          cover_image_url?: string | null;
          created_at?: string;
          delivery_radius_km?: number;
          description?: string;
          display_name?: string;
          fssai_number?: string | null;
          id?: string;
          is_accepting_orders?: boolean;
          is_pure_veg?: boolean;
          is_verified_chef?: boolean;
          latitude?: number | null;
          locality_id?: string;
          location?: unknown;
          longitude?: number | null;
          owner_profile_id?: string;
          reliability_score?: number | null;
          review_count?: number;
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
          subscription_id: string | null;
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
          subscription_id?: string | null;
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
          subscription_id?: string | null;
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
          {
            foreignKeyName: "ledger_entries_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "tiffin_subscriptions";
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
      location_demand_waitlist: {
        Row: {
          area_key: string;
          area_label: string;
          contact_email: string | null;
          created_at: string;
          id: string;
          latitude: number;
          longitude: number;
          postal_code: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          area_label: string;
          contact_email?: string | null;
          created_at?: string;
          id?: string;
          latitude: number;
          longitude: number;
          postal_code?: string | null;
          user_id?: string | null;
        };
        Update: {
          area_label?: string;
          contact_email?: string | null;
          created_at?: string;
          id?: string;
          latitude?: number;
          longitude?: number;
          postal_code?: string | null;
          user_id?: string | null;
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
      order_delivery_pins: {
        Row: {
          created_at: string;
          customer_id: string;
          order_id: string;
          pin_code: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          customer_id: string;
          order_id: string;
          pin_code: string;
        };
        Update: {
          created_at?: string;
          customer_id?: string;
          order_id?: string;
          pin_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_delivery_pins_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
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
          chef_sla_escalated_at: string | null;
          completed_at: string | null;
          created_at: string;
          customer_id: string;
          delivery_address_snapshot: NonNullable<Json>;
          delivery_fee_paise: number;
          delivery_pin_hash: string | null;
          delivery_pin_verified_at: string | null;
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
          wallet_applied_paise: number;
          wallet_promo_applied_paise: number;
          wallet_refund_applied_paise: number;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          chef_sla_escalated_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id: string;
          delivery_address_snapshot: NonNullable<Json>;
          delivery_fee_paise?: number;
          delivery_pin_hash?: string | null;
          delivery_pin_verified_at?: string | null;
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
          wallet_applied_paise?: number;
          wallet_promo_applied_paise?: number;
          wallet_refund_applied_paise?: number;
        };
        Update: {
          accepted_at?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          chef_sla_escalated_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id?: string;
          delivery_address_snapshot?: NonNullable<Json>;
          delivery_fee_paise?: number;
          delivery_pin_hash?: string | null;
          delivery_pin_verified_at?: string | null;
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
          wallet_applied_paise?: number;
          wallet_promo_applied_paise?: number;
          wallet_refund_applied_paise?: number;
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
          failure_reason: string | null;
          gateway_fee_paise: number;
          gateway_tax_paise: number;
          id: string;
          method_type: Database["public"]["Enums"]["payment_method_type"];
          order_id: string | null;
          payment_method: string;
          provider_reference: string | null;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          status: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr: string | null;
          subscription_id: string | null;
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
          failure_reason?: string | null;
          gateway_fee_paise?: number;
          gateway_tax_paise?: number;
          id?: string;
          method_type: Database["public"]["Enums"]["payment_method_type"];
          order_id?: string | null;
          payment_method?: string;
          provider_reference?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          status?: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr?: string | null;
          subscription_id?: string | null;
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
          failure_reason?: string | null;
          gateway_fee_paise?: number;
          gateway_tax_paise?: number;
          id?: string;
          method_type?: Database["public"]["Enums"]["payment_method_type"];
          order_id?: string | null;
          payment_method?: string;
          provider_reference?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          status?: Database["public"]["Enums"]["manual_upi_status"];
          submitted_utr?: string | null;
          subscription_id?: string | null;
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
            foreignKeyName: "payments_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "tiffin_subscriptions";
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
          referral_code: string | null;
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
          referral_code?: string | null;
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
          referral_code?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      promo_codes: {
        Row: {
          assigned_user_id: string | null;
          code: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          discount_type: string;
          discount_value: number;
          ends_at: string | null;
          first_order_only: boolean;
          id: string;
          is_active: boolean;
          max_discount_paise: number | null;
          max_per_user: number;
          max_total_redemptions: number | null;
          min_order_paise: number;
          redemption_count: number;
          starts_at: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_user_id?: string | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          discount_type: string;
          discount_value: number;
          ends_at?: string | null;
          first_order_only?: boolean;
          id?: string;
          is_active?: boolean;
          max_discount_paise?: number | null;
          max_per_user?: number;
          max_total_redemptions?: number | null;
          min_order_paise?: number;
          redemption_count?: number;
          starts_at?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          assigned_user_id?: string | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          discount_type?: string;
          discount_value?: number;
          ends_at?: string | null;
          first_order_only?: boolean;
          id?: string;
          is_active?: boolean;
          max_discount_paise?: number | null;
          max_per_user?: number;
          max_total_redemptions?: number | null;
          min_order_paise?: number;
          redemption_count?: number;
          starts_at?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      promo_redemptions: {
        Row: {
          address_fingerprint_hash: string | null;
          created_at: string;
          discount_paise: number;
          id: string;
          order_id: string;
          promo_id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_fingerprint_hash?: string | null;
          created_at?: string;
          discount_paise: number;
          id?: string;
          order_id: string;
          promo_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          address_fingerprint_hash?: string | null;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          order_id?: string;
          promo_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "promo_redemptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promo_redemptions_promo_id_fkey";
            columns: ["promo_id"];
            isOneToOne: false;
            referencedRelation: "promo_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      referrals: {
        Row: {
          created_at: string;
          id: string;
          qualifying_order_id: string | null;
          referee_id: string;
          referral_code: string;
          referrer_id: string;
          reward_promo_id: string | null;
          rewarded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          qualifying_order_id?: string | null;
          referee_id: string;
          referral_code: string;
          referrer_id: string;
          reward_promo_id?: string | null;
          rewarded_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          qualifying_order_id?: string | null;
          referee_id?: string;
          referral_code?: string;
          referrer_id?: string;
          reward_promo_id?: string | null;
          rewarded_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referrals_qualifying_order_id_fkey";
            columns: ["qualifying_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referrals_reward_promo_id_fkey";
            columns: ["reward_promo_id"];
            isOneToOne: false;
            referencedRelation: "promo_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      refunds: {
        Row: {
          admin_notes: string | null;
          amount_paise: number;
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          external_refund_reference: string | null;
          failure_reason: string | null;
          id: string;
          idempotency_key: string;
          order_id: string | null;
          payment_id: string;
          processed_at: string | null;
          processed_by: string | null;
          provider_refund_id: string | null;
          provider_refund_status: string | null;
          reason_code: string;
          reason_note: string;
          refund_destination: string;
          requested_by: string;
          status: Database["public"]["Enums"]["manual_refund_status"];
          subscription_id: string | null;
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
          failure_reason?: string | null;
          id?: string;
          idempotency_key: string;
          order_id?: string | null;
          payment_id: string;
          processed_at?: string | null;
          processed_by?: string | null;
          provider_refund_id?: string | null;
          provider_refund_status?: string | null;
          reason_code: string;
          reason_note: string;
          refund_destination?: string;
          requested_by: string;
          status?: Database["public"]["Enums"]["manual_refund_status"];
          subscription_id?: string | null;
          updated_at?: string;
        };
        Update: {
          admin_notes?: string | null;
          amount_paise?: number;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          external_refund_reference?: string | null;
          failure_reason?: string | null;
          id?: string;
          idempotency_key?: string;
          order_id?: string | null;
          payment_id?: string;
          processed_at?: string | null;
          processed_by?: string | null;
          provider_refund_id?: string | null;
          provider_refund_status?: string | null;
          reason_code?: string;
          reason_note?: string;
          refund_destination?: string;
          requested_by?: string;
          status?: Database["public"]["Enums"]["manual_refund_status"];
          subscription_id?: string | null;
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
      spatial_ref_sys: {
        Row: {
          auth_name: string | null;
          auth_srid: number | null;
          proj4text: string | null;
          srid: number;
          srtext: string | null;
        };
        ComputedFields: never;
        Insert: {
          auth_name?: string | null;
          auth_srid?: number | null;
          proj4text?: string | null;
          srid: number;
          srtext?: string | null;
        };
        Update: {
          auth_name?: string | null;
          auth_srid?: number | null;
          proj4text?: string | null;
          srid?: number;
          srtext?: string | null;
        };
        Relationships: [];
      };
      subscription_meal_days: {
        Row: {
          cutoff_at: string;
          id: string;
          meal_slot: string;
          service_date: string;
          skipped_at: string | null;
          status: string;
          subscription_id: string;
        };
        ComputedFields: never;
        Insert: {
          cutoff_at: string;
          id?: string;
          meal_slot: string;
          service_date: string;
          skipped_at?: string | null;
          status: string;
          subscription_id: string;
        };
        Update: {
          cutoff_at?: string;
          id?: string;
          meal_slot?: string;
          service_date?: string;
          skipped_at?: string | null;
          status?: string;
          subscription_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_meal_days_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "tiffin_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_messages: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          sender_id: string;
          sender_role: string;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          sender_id: string;
          sender_role: string;
          ticket_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          sender_id?: string;
          sender_role?: string;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          assigned_admin_id: string | null;
          category: string;
          created_at: string;
          description: string;
          id: string;
          order_id: string | null;
          priority: string;
          resolved_at: string | null;
          sla_due_at: string;
          status: string;
          subject: string;
          subscription_id: string | null;
          ticket_number: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_admin_id?: string | null;
          category: string;
          created_at?: string;
          description: string;
          id?: string;
          order_id?: string | null;
          priority?: string;
          resolved_at?: string | null;
          sla_due_at?: string;
          status?: string;
          subject: string;
          subscription_id?: string | null;
          ticket_number: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          assigned_admin_id?: string | null;
          category?: string;
          created_at?: string;
          description?: string;
          id?: string;
          order_id?: string | null;
          priority?: string;
          resolved_at?: string | null;
          sla_due_at?: string;
          status?: string;
          subject?: string;
          subscription_id?: string | null;
          ticket_number?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "tiffin_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      tiffin_plans: {
        Row: {
          created_at: string;
          cutoff_time_ist: string;
          dietary_type: string;
          id: string;
          is_active: boolean;
          kitchen_id: string;
          max_skips: number;
          meal_credits: number;
          meal_slot: string;
          name: string;
          plan_type: string;
          price_paise: number;
          service_days: string;
          weekly_menu: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          cutoff_time_ist?: string;
          dietary_type: string;
          id?: string;
          is_active?: boolean;
          kitchen_id: string;
          max_skips?: number;
          meal_credits: number;
          meal_slot: string;
          name: string;
          plan_type: string;
          price_paise: number;
          service_days?: string;
          weekly_menu: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          cutoff_time_ist?: string;
          dietary_type?: string;
          id?: string;
          is_active?: boolean;
          kitchen_id?: string;
          max_skips?: number;
          meal_credits?: number;
          meal_slot?: string;
          name?: string;
          plan_type?: string;
          price_paise?: number;
          service_days?: string;
          weekly_menu?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "tiffin_plans_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      tiffin_subscriptions: {
        Row: {
          address_id: string;
          admin_note: string | null;
          created_at: string;
          customer_id: string;
          id: string;
          kitchen_id: string;
          max_skips: number;
          payment_method: string;
          payment_submitted_at: string | null;
          plan_id: string;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          remaining_credits: number;
          skips_used: number;
          start_date: string;
          status: string;
          subscription_number: string;
          total_credits: number;
          total_paise: number;
          upi_utr: string | null;
          valid_until: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_id: string;
          admin_note?: string | null;
          created_at?: string;
          customer_id: string;
          id?: string;
          kitchen_id: string;
          max_skips?: number;
          payment_method?: string;
          payment_submitted_at?: string | null;
          plan_id: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          remaining_credits: number;
          skips_used?: number;
          start_date: string;
          status: string;
          subscription_number: string;
          total_credits: number;
          total_paise: number;
          upi_utr?: string | null;
          valid_until: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          address_id?: string;
          admin_note?: string | null;
          created_at?: string;
          customer_id?: string;
          id?: string;
          kitchen_id?: string;
          max_skips?: number;
          payment_method?: string;
          payment_submitted_at?: string | null;
          plan_id?: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          remaining_credits?: number;
          skips_used?: number;
          start_date?: string;
          status?: string;
          subscription_number?: string;
          total_credits?: number;
          total_paise?: number;
          upi_utr?: string | null;
          valid_until?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tiffin_subscriptions_address_id_fkey";
            columns: ["address_id"];
            isOneToOne: false;
            referencedRelation: "addresses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tiffin_subscriptions_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tiffin_subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "tiffin_plans";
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
          attempt_count: number;
          created_at: string;
          error_message: string | null;
          event_id: string;
          event_type: string;
          external_event_id: string | null;
          id: string;
          payload: NonNullable<Json>;
          processed_at: string | null;
          provider: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_count?: number;
          created_at?: string;
          error_message?: string | null;
          event_id: string;
          event_type: string;
          external_event_id?: string | null;
          id?: string;
          payload: NonNullable<Json>;
          processed_at?: string | null;
          provider: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempt_count?: number;
          created_at?: string;
          error_message?: string | null;
          event_id?: string;
          event_type?: string;
          external_event_id?: string | null;
          id?: string;
          payload?: NonNullable<Json>;
          processed_at?: string | null;
          provider?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      broadcast_campaigns: {
        Row: {
          action_url: string | null;
          audience_locality_id: string | null;
          audience_segment: string;
          body: string;
          created_at: string;
          created_by: string;
          id: string;
          sent_at: string | null;
          sent_count: number;
          status: string;
          target_count: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          action_url?: string | null;
          audience_locality_id?: string | null;
          audience_segment: string;
          body: string;
          created_at?: string;
          created_by: string;
          id?: string;
          sent_at?: string | null;
          sent_count?: number;
          status?: string;
          target_count?: number;
          title: string;
        };
        Update: {
          action_url?: string | null;
          audience_locality_id?: string | null;
          audience_segment?: string;
          body?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          sent_at?: string | null;
          sent_count?: number;
          status?: string;
          target_count?: number;
          title?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          email_enabled: boolean;
          in_app_enabled: boolean;
          marketing_opt_in: boolean;
          order_updates: boolean;
          push_enabled: boolean;
          subscription_updates: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          email_enabled?: boolean;
          in_app_enabled?: boolean;
          marketing_opt_in?: boolean;
          order_updates?: boolean;
          push_enabled?: boolean;
          subscription_updates?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          email_enabled?: boolean;
          in_app_enabled?: boolean;
          marketing_opt_in?: boolean;
          order_updates?: boolean;
          push_enabled?: boolean;
          subscription_updates?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          action_url: string | null;
          body: string;
          category: string;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          metadata: Json;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action_url?: string | null;
          body: string;
          category: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          metadata?: Json;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          action_url?: string | null;
          body?: string;
          category?: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          metadata?: Json;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_dispatch_dedupes: {
        Row: {
          created_at: string;
          dedupe_key: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dedupe_key: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          dedupe_key?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          is_active: boolean;
          last_seen_at: string;
          p256dh: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          is_active?: boolean;
          last_seen_at?: string;
          p256dh: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          is_active?: boolean;
          last_seen_at?: string;
          p256dh?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_accounts: {
        Row: {
          created_at: string;
          promo_balance_paise: number;
          refund_balance_paise: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          promo_balance_paise?: number;
          refund_balance_paise?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          promo_balance_paise?: number;
          refund_balance_paise?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_transactions: {
        Row: {
          amount_paise: number;
          balance_after_paise: number;
          bucket: string;
          created_at: string;
          created_by: string | null;
          description: string;
          direction: string;
          expires_at: string | null;
          id: string;
          idempotency_key: string;
          order_id: string | null;
          refund_id: string | null;
          remaining_paise: number;
          source_type: string;
          subscription_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          balance_after_paise: number;
          bucket: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          direction: string;
          expires_at?: string | null;
          id?: string;
          idempotency_key: string;
          order_id?: string | null;
          refund_id?: string | null;
          remaining_paise?: number;
          source_type: string;
          subscription_id?: string | null;
          user_id: string;
        };
        Update: {
          amount_paise?: number;
          balance_after_paise?: number;
          bucket?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          direction?: string;
          expires_at?: string | null;
          id?: string;
          idempotency_key?: string;
          order_id?: string | null;
          refund_id?: string | null;
          remaining_paise?: number;
          source_type?: string;
          subscription_id?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      geography_columns: {
        Row: {
          coord_dimension: number | null;
          f_geography_column: unknown;
          f_table_catalog: unknown;
          f_table_name: unknown;
          f_table_schema: unknown;
          srid: number | null;
          type: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      geometry_columns: {
        Row: {
          coord_dimension: number | null;
          f_geometry_column: unknown;
          f_table_catalog: string | null;
          f_table_name: unknown;
          f_table_schema: unknown;
          srid: number | null;
          type: string | null;
        };
        ComputedFields: never;
        Insert: {
          coord_dimension?: number | null;
          f_geometry_column?: unknown;
          f_table_catalog?: string | null;
          f_table_name?: unknown;
          f_table_schema?: unknown;
          srid?: number | null;
          type?: string | null;
        };
        Update: {
          coord_dimension?: number | null;
          f_geometry_column?: unknown;
          f_table_catalog?: string | null;
          f_table_name?: unknown;
          f_table_schema?: unknown;
          srid?: number | null;
          type?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      _get_runtime_config_bool: { Args: { p_default: boolean; p_key: string }; Returns: boolean };
      _get_runtime_config_int: { Args: { p_default: number; p_key: string }; Returns: number };
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string };
        Returns: undefined;
      };
      _postgis_index_extent: { Args: { col: string; tbl: unknown }; Returns: unknown };
      _postgis_pgsql_version: { Args: Record<PropertyKey, never>; Returns: string };
      _postgis_scripts_pgsql_version: { Args: Record<PropertyKey, never>; Returns: string };
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown };
        Returns: number;
      };
      _postgis_stats: { Args: { ""?: string; att_name: string; tbl: unknown }; Returns: string };
      _st_3dintersects: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_contains: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_containsproperly: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_dwithin: {
        Args: { geog1: unknown; geog2: unknown; tolerance: number; use_spheroid?: boolean };
        Returns: boolean;
      };
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_intersects: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_linecrossingdirection: { Args: { line1: unknown; line2: unknown }; Returns: number };
      _st_longestline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      _st_maxdistance: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      _st_orderingequals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_overlaps: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_sortablehash: { Args: { geom: unknown }; Returns: number };
      _st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      _st_voronoi: {
        Args: { clip?: unknown; g1: unknown; return_polygons?: boolean; tolerance?: number };
        Returns: unknown;
      };
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      addauth: { Args: { "": string }; Returns: boolean };
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string;
              column_name: string;
              new_dim: number;
              new_srid_in: number;
              new_type: string;
              schema_name: string;
              table_name: string;
              use_typmod?: boolean;
            };
            Returns: string;
          }
        | {
            Args: {
              column_name: string;
              new_dim: number;
              new_srid: number;
              new_type: string;
              schema_name: string;
              table_name: string;
              use_typmod?: boolean;
            };
            Returns: string;
          }
        | {
            Args: {
              column_name: string;
              new_dim: number;
              new_srid: number;
              new_type: string;
              table_name: string;
              use_typmod?: boolean;
            };
            Returns: string;
          };
      apply_razorpay_payment_verified: {
        Args: {
          p_amount_paise: number;
          p_currency: string;
          p_event_id?: string;
          p_gateway_fee_paise?: number;
          p_gateway_tax_paise?: number;
          p_razorpay_order_id: string;
          p_razorpay_payment_id: string;
        };
        Returns: Json;
      };
      apply_razorpay_refund_processed: {
        Args: {
          p_amount_paise: number;
          p_razorpay_payment_id: string;
          p_razorpay_refund_id: string;
          p_status: string;
        };
        Returns: Json;
      };
      cancel_tiffin_subscription_admin: {
        Args: {
          p_note: string;
          p_reason: string;
          p_refund_paise: number;
          p_subscription_id: string;
        };
        Returns: Json;
      };
      compute_tiffin_meal_cutoff: {
        Args: { p_meal_slot: string; p_plan_cutoff?: string; p_service_date: string };
        Returns: string;
      };
      create_tiffin_subscription: {
        Args: { p_address_id: string; p_plan_id: string; p_start_date: string };
        Returns: Json;
      };
      disablelongtransactions: { Args: Record<PropertyKey, never>; Returns: string };
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string;
              column_name: string;
              schema_name: string;
              table_name: string;
            };
            Returns: string;
          }
        | {
            Args: { column_name: string; schema_name: string; table_name: string };
            Returns: string;
          }
        | { Args: { column_name: string; table_name: string }; Returns: string };
      dropgeometrytable:
        | {
            Args: { catalog_name: string; schema_name: string; table_name: string };
            Returns: string;
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string };
      enablelongtransactions: { Args: Record<PropertyKey, never>; Returns: string };
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry: { Args: { "": string }; Returns: unknown };
      geometry_above: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_below: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_cmp: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      geometry_contained_3d: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_contains: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_contains_3d: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_distance_box: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      geometry_distance_centroid: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      geometry_eq: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_ge: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_gt: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_le: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_left: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_lt: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overabove: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overbelow: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overlaps: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overlaps_3d: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overleft: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_overright: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_right: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_same: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_same_3d: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geometry_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      geomfromewkt: { Args: { "": string }; Returns: unknown };
      gettransactionid: { Args: Record<PropertyKey, never>; Returns: unknown };
      has_active_role: {
        Args: { p_role: Database["public"]["Enums"]["user_role"] };
        Returns: boolean;
      };
      has_location_demand_waitlist_request: {
        Args: { p_area_label: string; p_postal_code?: string };
        Returns: boolean;
      };
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin_aal2: { Args: Record<PropertyKey, never>; Returns: boolean };
      list_chef_prep_subscription_meals: {
        Args: { p_kitchen_id: string; p_service_date: string };
        Returns: {
          area_label: string;
          customer_name: string;
          cutoff_at: string;
          dietary_type: string;
          meal_day_id: string;
          meal_slot: string;
          plan_name: string;
          status: string;
          subscription_number: string;
        }[];
      };
      list_nearby_active_kitchens: {
        Args: { p_lat: number; p_limit?: number; p_lng: number };
        Returns: {
          delivery_radius_km: number;
          description: string;
          display_name: string;
          distance_km: number;
          fssai_number: string;
          id: string;
          is_accepting_orders: boolean;
          is_pure_veg: boolean;
          latitude: number;
          locality_id: string;
          locality_name: string;
          longitude: number;
          slug: string;
        }[];
      };
      longtransactionsenabled: { Args: Record<PropertyKey, never>; Returns: boolean };
      mark_kitchen_payout_paid: {
        Args: {
          p_actor_id: string;
          p_bank_reference: string;
          p_notes?: string;
          p_payout_id: string;
        };
        Returns: {
          adjustments_paise: number;
          commission_paise: number;
          created_at: string;
          gross_paise: number;
          id: string;
          kitchen_id: string;
          net_payout_paise: number;
          notes: string | null;
          paid_at: string | null;
          paid_by: string | null;
          period_end: string;
          period_start: string;
          status: string;
          updated_at: string;
          utr_reference: string | null;
        };
      };
      mark_subscription_meal_delivered: { Args: { p_meal_day_id: string }; Returns: Json };
      next_invoice_number: { Args: { p_fy: string }; Returns: string };
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string };
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string };
        Returns: number;
      };
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string };
        Returns: number;
      };
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string };
        Returns: string;
      };
      postgis_extensions_upgrade: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_full_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_geos_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_lib_build_date: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_lib_revision: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_lib_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_libjson_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_liblwgeom_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_libprotobuf_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_libxml_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_proj_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_scripts_build_date: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_scripts_installed: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_scripts_released: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_svn_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_type_name: {
        Args: { coord_dimension: number; geomname: string; use_new_name?: boolean };
        Returns: string;
      };
      postgis_version: { Args: Record<PropertyKey, never>; Returns: string };
      postgis_wagyu_version: { Args: Record<PropertyKey, never>; Returns: string };
      review_chef_application: {
        Args: {
          p_application_id: string;
          p_decision: string;
          p_fssai_verified?: boolean;
          p_grant_verified_badge?: boolean;
          p_note?: string;
        };
        Returns: Json;
      };
      review_chef_verification_request: {
        Args: {
          p_admin_notes?: string;
          p_cover_image_url?: string;
          p_decision: string;
          p_fssai_verified?: boolean;
          p_grant_verified_badge?: boolean;
          p_request_id: string;
        };
        Returns: Json;
      };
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
      rpc_apply_promo_to_order: {
        Args: {
          p_address_fingerprint_hash?: string;
          p_order_id: string;
          p_promo_code: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      rpc_apply_wallet_to_order: {
        Args: { p_order_id: string; p_requested_paise?: number; p_user_id: string };
        Returns: Json;
      };
      rpc_credit_wallet: {
        Args: {
          p_actor_id?: string;
          p_amount_paise: number;
          p_bucket: string;
          p_description: string;
          p_expires_at?: string;
          p_idempotency_key: string;
          p_order_id?: string;
          p_refund_id?: string;
          p_source_type: string;
          p_subscription_id?: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      rpc_expire_unpaid_orders: { Args: { p_batch_limit?: number }; Returns: Json };
      rpc_expire_wallet_promo_credits: { Args: { p_batch_limit?: number }; Returns: Json };
      rpc_issue_instant_wallet_refund: {
        Args: { p_actor_id: string; p_refund_id: string };
        Returns: Json;
      };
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
      rpc_release_order_promo: { Args: { p_order_id: string }; Returns: boolean };
      rpc_release_order_wallet: { Args: { p_order_id: string }; Returns: Json };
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
      rpc_system_cancel_unaccepted_order: {
        Args: { p_order_id: string; p_reason?: string };
        Returns: Json;
      };
      rpc_submit_manual_upi_utr: {
        Args: { p_idempotency_key?: string; p_payment_id: string; p_utr: string };
        Returns: Json;
      };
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
      st_3dclosestpoint: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_3ddistance: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_3dintersects: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_3dlongestline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_3dmakebox: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_3dmaxdistance: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_3dshortestline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_addpoint: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | { Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }; Returns: number };
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number };
      st_asencodedpolyline: { Args: { geom: unknown; nprecision?: number }; Returns: string };
      st_asewkt: { Args: { "": string }; Returns: string };
      st_asgeojson:
        | { Args: { geog: unknown; maxdecimaldigits?: number; options?: number }; Returns: string }
        | { Args: { geom: unknown; maxdecimaldigits?: number; options?: number }; Returns: string }
        | {
            Args: {
              geom_column?: string;
              maxdecimaldigits?: number;
              pretty_bool?: boolean;
              r: Record<string, unknown>;
            };
            Returns: string;
          }
        | { Args: { "": string }; Returns: string };
      st_asgml:
        | {
            Args: {
              geog: unknown;
              id?: string;
              maxdecimaldigits?: number;
              nprefix?: string;
              options?: number;
            };
            Returns: string;
          }
        | { Args: { geom: unknown; maxdecimaldigits?: number; options?: number }; Returns: string }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown;
              id?: string;
              maxdecimaldigits?: number;
              nprefix?: string;
              options?: number;
              version: number;
            };
            Returns: string;
          }
        | {
            Args: {
              geom: unknown;
              id?: string;
              maxdecimaldigits?: number;
              nprefix?: string;
              options?: number;
              version: number;
            };
            Returns: string;
          };
      st_askml:
        | { Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }; Returns: string }
        | { Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }; Returns: string }
        | { Args: { "": string }; Returns: string };
      st_aslatlontext: { Args: { geom: unknown; tmpl?: string }; Returns: string };
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string };
      st_asmvtgeom: {
        Args: {
          bounds: unknown;
          buffer?: number;
          clip_geom?: boolean;
          extent?: number;
          geom: unknown;
        };
        Returns: unknown;
      };
      st_assvg:
        | { Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }; Returns: string }
        | { Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }; Returns: string }
        | { Args: { "": string }; Returns: string };
      st_astext: { Args: { "": string }; Returns: string };
      st_astwkb:
        | {
            Args: {
              geom: unknown;
              prec?: number;
              prec_m?: number;
              prec_z?: number;
              with_boxes?: boolean;
              with_sizes?: boolean;
            };
            Returns: string;
          }
        | {
            Args: {
              geom: unknown[];
              ids: number[];
              prec?: number;
              prec_m?: number;
              prec_z?: number;
              with_boxes?: boolean;
              with_sizes?: boolean;
            };
            Returns: string;
          };
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number };
        Returns: string;
      };
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_boundingdiagonal: { Args: { fits?: boolean; geom: unknown }; Returns: unknown };
      st_buffer:
        | { Args: { geom: unknown; options?: string; radius: number }; Returns: unknown }
        | { Args: { geom: unknown; quadsegs: number; radius: number }; Returns: unknown };
      st_centroid: { Args: { "": string }; Returns: unknown };
      st_clipbybox2d: { Args: { box: unknown; geom: unknown }; Returns: unknown };
      st_closestpoint: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_concavehull: {
        Args: { param_allow_holes?: boolean; param_geom: unknown; param_pctconvex: number };
        Returns: unknown;
      };
      st_contains: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_containsproperly: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_coorddim: { Args: { geometry: unknown }; Returns: number };
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number };
        Returns: unknown;
      };
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number };
        Returns: unknown;
      };
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number };
        Returns: unknown;
      };
      st_disjoint: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_distance:
        | { Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown; radius: number }; Returns: number };
      st_distancespheroid: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_dwithin: {
        Args: { geog1: unknown; geog2: unknown; tolerance: number; use_spheroid?: boolean };
        Returns: boolean;
      };
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | { Args: { box: unknown; dx: number; dy: number; dz?: number }; Returns: unknown }
        | {
            Args: { dm?: number; dx: number; dy: number; dz?: number; geom: unknown };
            Returns: unknown;
          };
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown };
      st_force3dm: { Args: { geom: unknown; mvalue?: number }; Returns: unknown };
      st_force3dz: { Args: { geom: unknown; zvalue?: number }; Returns: unknown };
      st_force4d: { Args: { geom: unknown; mvalue?: number; zvalue?: number }; Returns: unknown };
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | { Args: { area: unknown; npoints: number; seed: number }; Returns: unknown };
      st_geogfromtext: { Args: { "": string }; Returns: unknown };
      st_geographyfromtext: { Args: { "": string }; Returns: unknown };
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string };
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown };
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean;
          g: unknown;
          max_iter?: number;
          tolerance?: number;
        };
        Returns: unknown;
      };
      st_geometryfromtext: { Args: { "": string }; Returns: unknown };
      st_geomfromewkt: { Args: { "": string }; Returns: unknown };
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown };
      st_geomfromgml: { Args: { "": string }; Returns: unknown };
      st_geomfromkml: { Args: { "": string }; Returns: unknown };
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown };
      st_geomfromtext: { Args: { "": string }; Returns: unknown };
      st_gmltosql: { Args: { "": string }; Returns: unknown };
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean };
      st_hausdorffdistance: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number };
        Returns: unknown;
      };
      st_hexagongrid: {
        Args: { bounds: unknown; size: number };
        Returns: Record<string, unknown>[];
      };
      st_interpolatepoint: { Args: { line: unknown; point: unknown }; Returns: number };
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number };
        Returns: unknown;
      };
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown };
        Returns: Database["public"]["CompositeTypes"]["valid_detail"];
        SetofOptions: {
          from: "*";
          to: "valid_detail";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number };
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown };
      st_linecrossingdirection: { Args: { line1: unknown; line2: unknown }; Returns: number };
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string };
        Returns: unknown;
      };
      st_linefromtext: { Args: { "": string }; Returns: unknown };
      st_linelocatepoint: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown };
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number };
        Returns: unknown;
      };
      st_locatebetween: {
        Args: {
          frommeasure: number;
          geometry: unknown;
          leftrightoffset?: number;
          tomeasure: number;
        };
        Returns: unknown;
      };
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number };
        Returns: unknown;
      };
      st_longestline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_makebox2d: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_makeline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_makevalid: { Args: { geom: unknown; params: string }; Returns: unknown };
      st_maxdistance: { Args: { geom1: unknown; geom2: unknown }; Returns: number };
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number };
        Returns: unknown;
      };
      st_mlinefromtext: { Args: { "": string }; Returns: unknown };
      st_mpointfromtext: { Args: { "": string }; Returns: unknown };
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown };
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown };
      st_multipointfromtext: { Args: { "": string }; Returns: unknown };
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown };
      st_node: { Args: { g: unknown }; Returns: unknown };
      st_normalize: { Args: { geom: unknown }; Returns: unknown };
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string };
        Returns: unknown;
      };
      st_orderingequals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_overlaps: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_perimeter: { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number };
      st_pointfromtext: { Args: { "": string }; Returns: unknown };
      st_pointm: {
        Args: { mcoordinate: number; srid?: number; xcoordinate: number; ycoordinate: number };
        Returns: unknown;
      };
      st_pointz: {
        Args: { srid?: number; xcoordinate: number; ycoordinate: number; zcoordinate: number };
        Returns: unknown;
      };
      st_pointzm: {
        Args: {
          mcoordinate: number;
          srid?: number;
          xcoordinate: number;
          ycoordinate: number;
          zcoordinate: number;
        };
        Returns: unknown;
      };
      st_polyfromtext: { Args: { "": string }; Returns: unknown };
      st_polygonfromtext: { Args: { "": string }; Returns: unknown };
      st_project: { Args: { azimuth: number; distance: number; geog: unknown }; Returns: unknown };
      st_quantizecoordinates: {
        Args: { g: unknown; prec_m?: number; prec_x: number; prec_y?: number; prec_z?: number };
        Returns: unknown;
      };
      st_reduceprecision: { Args: { geom: unknown; gridsize: number }; Returns: unknown };
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string };
      st_removerepeatedpoints: { Args: { geom: unknown; tolerance?: number }; Returns: unknown };
      st_segmentize: { Args: { geog: unknown; max_segment_length: number }; Returns: unknown };
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown };
      st_sharedpaths: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_shortestline: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number };
        Returns: unknown;
      };
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number };
        Returns: unknown;
      };
      st_squaregrid: {
        Args: { bounds: unknown; size: number };
        Returns: Record<string, unknown>[];
      };
      st_srid:
        { Args: { geog: unknown }; Returns: number } | { Args: { geom: unknown }; Returns: number };
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number };
        Returns: unknown[];
      };
      st_swapordinates: { Args: { geom: unknown; ords: unknown }; Returns: unknown };
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number };
        Returns: unknown;
      };
      st_symmetricdifference: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown };
      st_tileenvelope: {
        Args: { bounds?: unknown; margin?: number; x: number; y: number; zoom: number };
        Returns: unknown;
      };
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_transform:
        | { Args: { from_proj: string; geom: unknown; to_proj: string }; Returns: unknown }
        | { Args: { from_proj: string; geom: unknown; to_srid: number }; Returns: unknown }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown };
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown };
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | { Args: { geom1: unknown; geom2: unknown; gridsize: number }; Returns: unknown };
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number };
        Returns: unknown;
      };
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number };
        Returns: unknown;
      };
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean };
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown };
      st_wkttosql: { Args: { "": string }; Returns: unknown };
      st_wrapx: { Args: { geom: unknown; move: number; wrap: number }; Returns: unknown };
      submit_location_demand_waitlist: {
        Args: {
          p_area_label: string;
          p_contact_email?: string;
          p_latitude: number;
          p_longitude: number;
          p_postal_code?: string;
        };
        Returns: Json;
      };
      submit_subscription_utr: {
        Args: { p_subscription_id: string; p_utr: string };
        Returns: Json;
      };
      toggle_subscription_meal_skip: { Args: { p_meal_day_id: string }; Returns: Json };
      unlockrows: { Args: { "": string }; Returns: number };
      updategeometrysrid: {
        Args: {
          catalogn_name: string;
          column_name: string;
          new_srid_in: number;
          schema_name: string;
          table_name: string;
        };
        Returns: string;
      };
      upsert_and_submit_chef_application: {
        Args: {
          p_address_line: string;
          p_cuisine_summary: string;
          p_date_of_birth?: string;
          p_delivery_radius_km: number;
          p_fssai_number: string;
          p_gender?: string;
          p_guidelines_checklist: Json;
          p_is_pure_veg?: boolean;
          p_kitchen_name: string;
          p_kyc_doc_keys?: Json;
          p_latitude: number;
          p_legal_full_name?: string;
          p_locality_id: string;
          p_longitude: number;
          p_private_phone?: string;
          p_submit?: boolean;
        };
        Returns: Json;
      };
      verify_subscription_payment: {
        Args: { p_approve: boolean; p_note?: string; p_subscription_id: string };
        Returns: Json;
      };
      mark_all_notifications_read: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      mark_notification_read: {
        Args: { p_notification_id: string };
        Returns: {
          action_url: string | null;
          body: string;
          category: string;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          metadata: Json;
          read_at: string | null;
          title: string;
          user_id: string;
        };
      };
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
        | "PLATFORM_ABSORPTION_EXPENSE"
        | "CUSTOMER_WALLET_LIABILITY"
        | "WALLET_PROMO_EXPENSE";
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
      geometry_dump: {
        path: number[] | null;
        geom: unknown;
      };
      valid_detail: {
        valid: boolean | null;
        reason: string | null;
        location: unknown;
      };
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
        "CUSTOMER_WALLET_LIABILITY",
        "WALLET_PROMO_EXPENSE",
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
