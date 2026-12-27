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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      bot_settings: {
        Row: {
          key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: []
      }
      bot_users: {
        Row: {
          balance: number
          created_at: string
          first_name: string | null
          id: string
          is_banned: boolean
          language: string
          last_name: string | null
          last_seen_at: string
          points: number
          referral_code: string
          referral_count: number
          referral_earnings: number
          referred_by: number | null
          state: NonNullable<Json>
          telegram_id: number
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          first_name?: string | null
          id?: string
          is_banned?: boolean
          language?: string
          last_name?: string | null
          last_seen_at?: string
          points?: number
          referral_code: string
          referral_count?: number
          referral_earnings?: number
          referred_by?: number | null
          state?: NonNullable<Json>
          telegram_id: number
          updated_at?: string
          username?: string | null
        }
        Update: {
          balance?: number
          created_at?: string
          first_name?: string | null
          id?: string
          is_banned?: boolean
          language?: string
          last_name?: string | null
          last_seen_at?: string
          points?: number
          referral_code?: string
          referral_count?: number
          referral_earnings?: number
          referred_by?: number | null
          state?: NonNullable<Json>
          telegram_id?: number
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      broadcasts: {
        Row: {
          created_at: string
          failed_count: number
          id: string
          sent_count: number
          text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failed_count?: number
          id?: string
          sent_count?: number
          text: string
        }
        Update: {
          created_at?: string
          failed_count?: number
          id?: string
          sent_count?: number
          text?: string
        }
        Relationships: []
      }
      crypto_payments: {
        Row: {
          address: string | null
          created_at: string
          expected_amount: number
          id: string
          provider: string
          reconciled_at: string | null
          status: string
          telegram_id: number
          tx_hash: string | null
          unique_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          expected_amount?: number
          id?: string
          provider?: string
          reconciled_at?: string | null
          status?: string
          telegram_id: number
          tx_hash?: string | null
          unique_amount?: number
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          expected_amount?: number
          id?: string
          provider?: string
          reconciled_at?: string | null
          status?: string
          telegram_id?: number
          tx_hash?: string | null
          unique_amount?: number
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          created_at: string
          direction: string
          id: string
          raw: Json | null
          telegram_id: number
          text: string | null
          update_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction?: string
          id?: string
          raw?: Json | null
          telegram_id: number
          text?: string | null
          update_id?: number | null
        }
        Update: {
          created_at?: string
          direction?: string
          id?: string
          raw?: Json | null
          telegram_id?: number
          text?: string | null
          update_id?: number | null
        }
        Relationships: []
      }
      orders: {
        Row: {
          created_at: string
          delivered_codes: string[]
          id: string
          note: string | null
          order_no: number
          payment_method: string
          product_id: string | null
          product_name: string
          quantity: number
          status: string
          telegram_id: number
          total: number
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_codes?: string[]
          id?: string
          note?: string | null
          order_no?: number
          payment_method?: string
          product_id?: string | null
          product_name: string
          quantity?: number
          status?: string
          telegram_id: number
          total?: number
          unit_price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          delivered_codes?: string[]
          id?: string
          note?: string | null
          order_no?: number
          payment_method?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          status?: string
          telegram_id?: number
          total?: number
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_codes: {
        Row: {
          code: string
          created_at: string
          id: string
          is_sold: boolean
          order_id: string | null
          product_id: string
          sold_to: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_sold?: boolean
          order_id?: string | null
          product_id: string
          sold_to?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_sold?: boolean
          order_id?: string | null
          product_id?: string
          sold_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_codes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          created_at: string
          delivery_type: string
          description: string | null
          emoji: string
          force_out_of_stock: boolean
          id: string
          image_url: string | null
          is_active: boolean
          is_preorder: boolean
          low_stock_threshold: number
          name: string
          points_price: number | null
          price: number
          shared_content: string | null
          shared_delivery: boolean
          sold_count: number
          sort_order: number
          stock_quantity: number
          updated_at: string
          warranty: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          delivery_type?: string
          description?: string | null
          emoji?: string
          force_out_of_stock?: boolean
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_preorder?: boolean
          low_stock_threshold?: number
          name: string
          points_price?: number | null
          price?: number
          shared_content?: string | null
          shared_delivery?: boolean
          sold_count?: number
          sort_order?: number
          stock_quantity?: number
          updated_at?: string
          warranty?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          delivery_type?: string
          description?: string | null
          emoji?: string
          force_out_of_stock?: boolean
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_preorder?: boolean
          low_stock_threshold?: number
          name?: string
          points_price?: number | null
          price?: number
          shared_content?: string | null
          shared_delivery?: boolean
          sold_count?: number
          sort_order?: number
          stock_quantity?: number
          updated_at?: string
          warranty?: string | null
        }
        Relationships: []
      }
      support_tickets: {
        Row: {
          created_at: string
          id: string
          message: string
          reply: string | null
          status: string
          telegram_id: number
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          reply?: string | null
          status?: string
          telegram_id: number
          topic?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          reply?: string | null
          status?: string
          telegram_id?: number
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          created_at: string
          id: string
          kind: string
          method: string | null
          note: string | null
          proof_url: string | null
          reference: string | null
          sender_info: string | null
          status: string
          telegram_id: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          kind?: string
          method?: string | null
          note?: string | null
          proof_url?: string | null
          reference?: string | null
          sender_info?: string | null
          status?: string
          telegram_id: number
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          kind?: string
          method?: string | null
          note?: string | null
          proof_url?: string | null
          reference?: string | null
          sender_info?: string | null
          status?: string
          telegram_id?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
