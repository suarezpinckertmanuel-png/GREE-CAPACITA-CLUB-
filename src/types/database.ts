export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      automation_runs: {
        Row: {
          affected: number
          details: Json
          failed: number
          finished_at: string | null
          id: number
          job: string
          run_by: string | null
          started_at: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          affected?: number
          details?: Json
          failed?: number
          finished_at?: string | null
          id?: never
          job: string
          run_by?: string | null
          started_at?: string
          trigger: string
        }
        Update: {
          affected?: number
          details?: Json
          failed?: number
          finished_at?: string | null
          id?: never
          job?: string
          run_by?: string | null
          started_at?: string
          trigger?: string
        }
        Relationships: []
      }
      audit_queue: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          reason: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          sale_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          reason: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sale_id: string
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          reason?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sale_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_queue_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: never
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: never
        }
        Relationships: []
      }
      inventory_imports: {
        Row: {
          created_at: string
          created_by: string | null
          errors: Json
          file_name: string | null
          id: string
          rows_error: number
          rows_ok: number
          rows_total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          errors?: Json
          file_name?: string | null
          id?: string
          rows_error: number
          rows_ok: number
          rows_total: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          errors?: Json
          file_name?: string | null
          id?: string
          rows_error?: number
          rows_ok?: number
          rows_total?: number
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          import_id: string | null
          notes: string | null
          product_id: string
          serial: string
          status: Database["public"]["Enums"]["inventory_status"]
          store_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          import_id?: string | null
          notes?: string | null
          product_id: string
          serial: string
          status?: Database["public"]["Enums"]["inventory_status"]
          store_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          import_id?: string | null
          notes?: string | null
          product_id?: string
          serial?: string
          status?: Database["public"]["Enums"]["inventory_status"]
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "inventory_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      milestone_achievements: {
        Row: {
          achieved_at: string
          delivered_at: string | null
          delivered_by: string | null
          id: string
          milestone_id: string
          stamps_at: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achieved_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          id?: string
          milestone_id: string
          stamps_at: number
          user_id: string
        }
        Update: {
          achieved_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          id?: string
          milestone_id?: string
          stamps_at?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestone_achievements_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestone_achievements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          reward_description: string | null
          reward_name: string
          stamps_required: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          reward_description?: string | null
          reward_name: string
          stamps_required: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          reward_description?: string | null
          reward_name?: string
          stamps_required?: number
          updated_at?: string
        }
        Relationships: []
      }
      redemption_events: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          redemption_id: string
          seq: number
          status: Database["public"]["Enums"]["redemption_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          redemption_id: string
          seq?: number
          status: Database["public"]["Enums"]["redemption_status"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          redemption_id?: string
          seq?: number
          status?: Database["public"]["Enums"]["redemption_status"]
        }
        Relationships: [
          {
            foreignKeyName: "redemption_events_redemption_id_fkey"
            columns: ["redemption_id"]
            isOneToOne: false
            referencedRelation: "redemptions"
            referencedColumns: ["id"]
          },
        ]
      }
      redemptions: {
        Row: {
          created_at: string
          delivered_at: string | null
          id: string
          points_total: number
          points_unit: number
          quantity: number
          reward_id: string
          reward_name: string
          status: Database["public"]["Enums"]["redemption_status"]
          status_reason: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
          user_note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          points_total: number
          points_unit: number
          quantity: number
          reward_id: string
          reward_name: string
          status?: Database["public"]["Enums"]["redemption_status"]
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
          user_note?: string | null
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          points_total?: number
          points_unit?: number
          quantity?: number
          reward_id?: string
          reward_name?: string
          status?: Database["public"]["Enums"]["redemption_status"]
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          user_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "redemptions_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "reward_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "redemptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_catalog: {
        Row: {
          available_from: string | null
          available_until: string | null
          category: string | null
          created_at: string
          description: string | null
          id: string
          image_path: string | null
          is_active: boolean
          max_per_user: number | null
          min_level: Database["public"]["Enums"]["user_level"] | null
          name: string
          points_cost: number
          sort_order: number
          stock: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available_from?: string | null
          available_until?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          max_per_user?: number | null
          min_level?: Database["public"]["Enums"]["user_level"] | null
          name: string
          points_cost: number
          sort_order?: number
          stock?: number | null
          updated_at?: string
        }
        Update: {
          available_from?: string | null
          available_until?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          max_per_user?: number | null
          min_level?: Database["public"]["Enums"]["user_level"] | null
          name?: string
          points_cost?: number
          sort_order?: number
          stock?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      retail_demos: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          photo_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["retail_status"]
          status_reason: string | null
          store_id: string
          user_id: string
          week_start: string
          customer_name: string | null
          demo_date: string
          sale_id: string | null
          sale_linked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["retail_status"]
          status_reason?: string | null
          store_id: string
          user_id: string
          week_start: string
          customer_name?: string | null
          demo_date: string
          sale_id?: string | null
          sale_linked_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["retail_status"]
          status_reason?: string | null
          store_id?: string
          user_id?: string
          week_start?: string
          customer_name?: string | null
          demo_date?: string
          sale_id?: string | null
          sale_linked_at?: string | null
        }
        Relationships: []
      }
      retail_checkins: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          photo_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["retail_status"]
          status_reason: string | null
          store_id: string
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["retail_status"]
          status_reason?: string | null
          store_id: string
          user_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["retail_status"]
          status_reason?: string | null
          store_id?: string
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      permissions: {
        Row: {
          code: string
          description: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description: string
        }
        Update: {
          code?: string
          description?: string
        }
        Relationships: []
      }
      points_ledger: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          created_by: string | null
          description: string
          details: Json
          id: string
          ref_key: string | null
          reference_id: string | null
          reference_type: string | null
          seq: number
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          created_by?: string | null
          description: string
          details?: Json
          id?: string
          ref_key?: string | null
          reference_id?: string | null
          reference_type?: string | null
          seq?: number
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          created_by?: string | null
          description?: string
          details?: Json
          id?: string
          ref_key?: string | null
          reference_id?: string | null
          reference_type?: string | null
          seq?: number
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "points_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          btu: number
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          btu: number
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          btu?: number
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          ci: string
          city: string
          created_at: string
          full_name: string
          id: string
          level: Database["public"]["Enums"]["user_level"]
          member_code: string | null
          phone: string
          primary_store_id: string | null
          role_code: string
          status: Database["public"]["Enums"]["approval_status"]
          status_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          ci: string
          city: string
          created_at?: string
          full_name: string
          id: string
          level?: Database["public"]["Enums"]["user_level"]
          member_code?: string | null
          phone: string
          primary_store_id?: string | null
          role_code: string
          status?: Database["public"]["Enums"]["approval_status"]
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          ci?: string
          city?: string
          created_at?: string
          full_name?: string
          id?: string
          level?: Database["public"]["Enums"]["user_level"]
          member_code?: string | null
          phone?: string
          primary_store_id?: string | null
          role_code?: string
          status?: Database["public"]["Enums"]["approval_status"]
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_primary_store_id_fkey"
            columns: ["primary_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["code"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_code: string
          role_code: string
        }
        ComputedFields: never
        Insert: {
          permission_code: string
          role_code: string
        }
        Update: {
          permission_code?: string
          role_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "role_permissions_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["code"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          is_active: boolean
          is_admin: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          is_admin?: boolean
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          is_admin?: boolean
          name?: string
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          btu: number
          created_at: string
          id: string
          inventory_item_id: string
          product_id: string
          sale_id: string
          serial: string
          voided: boolean
        }
        ComputedFields: never
        Insert: {
          btu: number
          created_at?: string
          id?: string
          inventory_item_id: string
          product_id: string
          sale_id: string
          serial: string
          voided?: boolean
        }
        Update: {
          btu?: number
          created_at?: string
          id?: string
          inventory_item_id?: string
          product_id?: string
          sale_id?: string
          serial?: string
          voided?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_photos: {
        Row: {
          created_at: string
          id: string
          kind: string
          sale_id: string
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          sale_id: string
          storage_path: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          sale_id?: string
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_photos_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          audit_reasons: string[]
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          id: string
          invoice_number: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sale_date: string
          status: Database["public"]["Enums"]["sale_status"]
          status_reason: string | null
          store_id: string
          total_btu: number
          units: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audit_reasons?: string[]
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          invoice_number?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_date: string
          status?: Database["public"]["Enums"]["sale_status"]
          status_reason?: string | null
          store_id: string
          total_btu: number
          units: number
          updated_at?: string
          user_id: string
        }
        Update: {
          audit_reasons?: string[]
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          invoice_number?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_date?: string
          status?: Database["public"]["Enums"]["sale_status"]
          status_reason?: string | null
          store_id?: string
          total_btu?: number
          units?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_users: {
        Row: {
          created_at: string
          is_active: boolean
          store_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_active?: boolean
          store_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          store_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_users_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stamp_ledger: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          created_by: string | null
          description: string
          id: string
          ref_key: string | null
          reference_id: string | null
          reference_type: string | null
          seq: number
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          ref_key?: string | null
          reference_id?: string | null
          reference_type?: string | null
          seq?: number
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          ref_key?: string | null
          reference_id?: string | null
          reference_type?: string | null
          seq?: number
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stamp_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          address: string | null
          city: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          description: string
          key: string
          updated_at: string
          updated_by: string | null
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          description: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Update: {
          description?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      user_balances: {
        Row: {
          points: number
          stamps: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          points?: number
          stamps?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          points?: number
          stamps?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_balances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_link_demo_sale: {
        Args: { p_demo_id: string; p_sale_id: string }
        Returns: Database["public"]["Tables"]["retail_demos"]["Row"]
      }
      admin_review_retail: {
        Args: { p_action: string; p_id: string; p_kind: string; p_reason?: string }
        Returns: Json
      }
      retail_ranking: {
        Args: Record<PropertyKey, never>
        Returns: {
          rank_position: number
          store_id: string
          store_name: string
          city: string
          units_loaded: number
          units_confirmed: number
          pct: number
          level: string | null
          is_mine: boolean
          formula: string
        }[]
      }
      retail_store_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          store_id: string
          store_name: string
          city: string
          units_window: number
          window_days: number
          level: string | null
          next_level: string | null
          next_level_units: number | null
          checkin_status: string | null
          demos_this_week: number
          demo_max_per_week: number
        }[]
      }
      submit_checkin: {
        Args: { p_notes?: string; p_photo_path?: string; p_store_id: string }
        Returns: Database["public"]["Tables"]["retail_checkins"]["Row"]
      }
      submit_demo: {
        Args: { p_customer_name?: string; p_demo_date: string; p_notes?: string; p_photo_path?: string; p_store_id: string }
        Returns: Database["public"]["Tables"]["retail_demos"]["Row"]
      }
      admin_close_due_weeks: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ranking_week: {
        Args: { p_week?: string }
        Returns: {
          week_start: string
          is_closed: boolean
          rank_position: number
          display_name: string
          city: string
          member_code: string | null
          units: number
          is_winner: boolean
          is_me: boolean
        }[]
      }
      weekly_winners: {
        Args: { p_limit?: number }
        Returns: {
          week_start: string
          week_end: string
          display_name: string | null
          city: string | null
          units: number | null
          is_me: boolean | null
        }[]
      }
      admin_update_redemption: {
        Args: { p_action: string; p_note?: string; p_redemption_id: string }
        Returns: Database["public"]["Tables"]["redemptions"]["Row"]
      }
      cancel_redemption: {
        Args: { p_redemption_id: string }
        Returns: Database["public"]["Tables"]["redemptions"]["Row"]
      }
      request_redemption: {
        Args: { p_note?: string; p_quantity?: number; p_reward_id: string }
        Returns: Database["public"]["Tables"]["redemptions"]["Row"]
      }
      admin_review_sale: {
        Args: { p_action: string; p_reason?: string; p_sale_id: string }
        Returns: Database["public"]["Tables"]["sales"]["Row"]
      }
      admin_adjust_points: {
        Args: { p_amount: number; p_reason: string; p_user_id: string }
        Returns: number
      }
      admin_deliver_milestone: {
        Args: { p_achievement_id: string }
        Returns: Database["public"]["Tables"]["milestone_achievements"]["Row"]
      }
      admin_import_inventory: {
        Args: { p_file_name?: string; p_rows: Json }
        Returns: Json
      }
      admin_run_auto_confirm: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      admin_auto_confirm_preview: {
        Args: { p_limit?: number }
        Returns: {
          blockers: string[]
          created_at: string
          due_at: string
          full_name: string
          member_code: string | null
          sale_id: string
          store_name: string
          units: number
        }[]
      }
      admin_stats: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: Json
      }
      admin_update_setting: {
        Args: { p_key: string; p_reason: string; p_value: Json }
        Returns: Database["public"]["Tables"]["system_settings"]["Row"]
      }
      admin_update_user: {
        Args: { p_primary_store?: string | null; p_role_code: string; p_store_ids: string[]; p_user_id: string }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      admin_set_level: {
        Args: { p_level: Database["public"]["Enums"]["user_level"]; p_reason: string; p_user_id: string }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      check_serial: {
        Args: { p_serial: string; p_store_id: string }
        Returns: {
          product_btu: number
          product_name: string
          result: string
        }[]
      }
      register_profile: {
        Args: {
          p_ci: string
          p_city: string
          p_full_name: string
          p_role_code: string
          p_store_id?: string
        }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          ci: string
          city: string
          created_at: string
          full_name: string
          id: string
          member_code: string | null
          phone: string
          primary_store_id: string | null
          role_code: string
          status: Database["public"]["Enums"]["approval_status"]
          status_reason: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_sale: {
        Args: {
          p_customer_name?: string
          p_customer_phone?: string
          p_invoice_number?: string
          p_photos?: Json
          p_sale_date: string
          p_serials: string[]
          p_store_id: string
        }
        Returns: Database["public"]["Tables"]["sales"]["Row"]
      }
    }
    Enums: {
      approval_status: "pendiente" | "aprobado" | "suspendido" | "rechazado"
      inventory_status: "disponible" | "vendido" | "bloqueado"
      retail_status: "pendiente" | "confirmado" | "rechazado"
      redemption_status: "solicitado" | "aprobado" | "preparado" | "entregado" | "rechazado" | "cancelado"
      sale_status: "pendiente" | "en_auditoria" | "confirmado" | "rechazado"
      user_level: "registrado" | "verificado" | "embajador"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      approval_status: ["pendiente", "aprobado", "suspendido", "rechazado"],
      inventory_status: ["disponible", "vendido", "bloqueado"],
      retail_status: ["pendiente", "confirmado", "rechazado"],
      redemption_status: ["solicitado", "aprobado", "preparado", "entregado", "rechazado", "cancelado"],
      sale_status: ["pendiente", "en_auditoria", "confirmado", "rechazado"],
      user_level: ["registrado", "verificado", "embajador"],
    },
  },
} as const
