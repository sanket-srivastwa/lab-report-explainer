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
      ai_api_keys: {
        Row: {
          api_key: string
          created_at: string
          enabled: boolean
          id: string
          label: string
          model_explain: string | null
          model_extract: string | null
          model_insights: string | null
          priority: number
          provider: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          created_at?: string
          enabled?: boolean
          id?: string
          label: string
          model_explain?: string | null
          model_extract?: string | null
          model_insights?: string | null
          priority?: number
          provider: string
        }
        Update: {
          api_key?: string
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string
          model_explain?: string | null
          model_extract?: string | null
          model_insights?: string | null
          priority?: number
          provider?: string
        }
        Relationships: []
      }
      critical_thresholds: {
        Row: {
          high: number | null
          low: number | null
          source: string | null
          test_name: string
        }
        ComputedFields: never
        Insert: {
          high?: number | null
          low?: number | null
          source?: string | null
          test_name: string
        }
        Update: {
          high?: number | null
          low?: number | null
          source?: string | null
          test_name?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          created_at: string | null
          file_path: string | null
          id: string
          insights: Json | null
          insights_generated_at: string | null
          lab_name: string | null
          member_id: string | null
          record_type: string | null
          report_date: string | null
          status: string | null
          summary: Json | null
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          file_path?: string | null
          id?: string
          insights?: Json | null
          insights_generated_at?: string | null
          lab_name?: string | null
          member_id?: string | null
          record_type?: string | null
          report_date?: string | null
          status?: string | null
          summary?: Json | null
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          file_path?: string | null
          id?: string
          insights?: Json | null
          insights_generated_at?: string | null
          lab_name?: string | null
          member_id?: string | null
          record_type?: string | null
          report_date?: string | null
          status?: string | null
          summary?: Json | null
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      results: {
        Row: {
          confidence: number | null
          explanation: Json | null
          id: string
          ref_high: number | null
          ref_low: number | null
          report_id: string | null
          status: string | null
          test_key: string | null
          test_name: string | null
          trend: Json | null
          unit: string | null
          value_numeric: number | null
          value_raw: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          explanation?: Json | null
          id?: string
          ref_high?: number | null
          ref_low?: number | null
          report_id?: string | null
          status?: string | null
          test_key?: string | null
          test_name?: string | null
          trend?: Json | null
          unit?: string | null
          value_numeric?: number | null
          value_raw?: string | null
        }
        Update: {
          confidence?: number | null
          explanation?: Json | null
          id?: string
          ref_high?: number | null
          ref_low?: number | null
          report_id?: string | null
          status?: string | null
          test_key?: string | null
          test_name?: string | null
          trend?: Json | null
          unit?: string | null
          value_numeric?: number | null
          value_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "results_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      test_aliases: {
        Row: {
          alias: string
          canonical_name: string | null
          canonical_unit: string | null
          test_key: string | null
        }
        ComputedFields: never
        Insert: {
          alias: string
          canonical_name?: string | null
          canonical_unit?: string | null
          test_key?: string | null
        }
        Update: {
          alias?: string
          canonical_name?: string | null
          canonical_unit?: string | null
          test_key?: string | null
        }
        Relationships: []
      }
      test_knowledge: {
        Row: {
          created_at: string
          test_key: string
          what_it_measures: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          test_key: string
          what_it_measures: string
        }
        Update: {
          created_at?: string
          test_key?: string
          what_it_measures?: string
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
