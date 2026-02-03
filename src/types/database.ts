export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      ad_accounts: {
        Row: {
          id: string
          meta_ad_account_id: string
          name: string
          timezone: string
          created_at: string
        }
        Insert: {
          id?: string
          meta_ad_account_id: string
          name: string
          timezone: string
          created_at?: string
        }
        Update: {
          id?: string
          meta_ad_account_id?: string
          name?: string
          timezone?: string
          created_at?: string
        }
      }
      campaigns: {
        Row: {
          id: string
          ad_account_id: string
          meta_campaign_id: string
          name: string
          objective: string | null
          optimization_goal: string | null
          destination_type: string | null
          conversion_event: string | null
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          ad_account_id: string
          meta_campaign_id: string
          name: string
          objective?: string | null
          optimization_goal?: string | null
          destination_type?: string | null
          conversion_event?: string | null
          status: string
          created_at?: string
        }
        Update: {
          id?: string
          ad_account_id?: string
          meta_campaign_id?: string
          name?: string
          objective?: string | null
          optimization_goal?: string | null
          destination_type?: string | null
          conversion_event?: string | null
          status?: string
          created_at?: string
        }
      }
      adsets: {
        Row: {
          id: string
          campaign_id: string
          meta_adset_id: string
          name: string
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          campaign_id: string
          meta_adset_id: string
          name: string
          status: string
          created_at?: string
        }
        Update: {
          id?: string
          campaign_id?: string
          meta_adset_id?: string
          name?: string
          status?: string
          created_at?: string
        }
      }
      ads: {
        Row: {
          id: string
          campaign_id: string
          adset_id: string | null
          meta_ad_id: string
          name: string
          status: string
          creative_type: string | null
          creative_hash: string | null
          created_at: string
        }
        Insert: {
          id?: string
          campaign_id: string
          adset_id?: string | null
          meta_ad_id: string
          name: string
          status: string
          creative_type?: string | null
          creative_hash?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          campaign_id?: string
          adset_id?: string | null
          meta_ad_id?: string
          name?: string
          status?: string
          creative_type?: string | null
          creative_hash?: string | null
          created_at?: string
        }
      }
      scopes: {
        Row: {
          id: string
          ad_account_id: string
          name: string
          scope_type: string
          primary_kpi: string
          kpi_target: number | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          ad_account_id: string
          name: string
          scope_type: string
          primary_kpi: string
          kpi_target?: number | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          ad_account_id?: string
          name?: string
          scope_type?: string
          primary_kpi?: string
          kpi_target?: number | null
          created_by?: string | null
          created_at?: string
        }
      }
      scope_campaigns: {
        Row: {
          scope_id: string
          campaign_id: string
          weight: number
        }
        Insert: {
          scope_id: string
          campaign_id: string
          weight?: number
        }
        Update: {
          scope_id?: string
          campaign_id?: string
          weight?: number
        }
      }
      ad_daily_metrics: {
        Row: {
          ad_id: string
          scope_id: string
          date: string
          spend: number
          impressions: number
          reach: number
          leads: number
          frequency: number | null
          created_at: string
        }
        Insert: {
          ad_id: string
          scope_id: string
          date: string
          spend: number
          impressions: number
          reach: number
          leads: number
          frequency?: number | null
          created_at?: string
        }
        Update: {
          ad_id?: string
          scope_id?: string
          date?: string
          spend?: number
          impressions?: number
          reach?: number
          leads?: number
          frequency?: number | null
          created_at?: string
        }
      }
      scope_daily_metrics: {
        Row: {
          scope_id: string
          date: string
          spend: number
          impressions: number
          reach: number
          leads: number
          frequency: number | null
          created_at: string
        }
        Insert: {
          scope_id: string
          date: string
          spend: number
          impressions: number
          reach: number
          leads: number
          frequency?: number | null
          created_at?: string
        }
        Update: {
          scope_id?: string
          date?: string
          spend?: number
          impressions?: number
          reach?: number
          leads?: number
          frequency?: number | null
          created_at?: string
        }
      }
      ad_scorecard: {
        Row: {
          ad_id: string
          scope_id: string
          window_end_date: string
          window_days: number
          converter_score: number
          explorer_score: number
          role: string
          monopoly_flag: boolean
          saturation_context: boolean
          notes: string | null
          updated_at: string
        }
        Insert: {
          ad_id: string
          scope_id: string
          window_end_date: string
          window_days: number
          converter_score: number
          explorer_score: number
          role: string
          monopoly_flag?: boolean
          saturation_context?: boolean
          notes?: string | null
          updated_at?: string
        }
        Update: {
          ad_id?: string
          scope_id?: string
          window_end_date?: string
          window_days?: number
          converter_score?: number
          explorer_score?: number
          role?: string
          monopoly_flag?: boolean
          saturation_context?: boolean
          notes?: string | null
          updated_at?: string
        }
      }
      alerts: {
        Row: {
          id: string
          scope_id: string
          date: string
          alert_type: string
          severity: string
          message: string
          metadata: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          scope_id: string
          date: string
          alert_type: string
          severity: string
          message: string
          metadata?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          scope_id?: string
          date?: string
          alert_type?: string
          severity?: string
          message?: string
          metadata?: Json | null
          created_at?: string
        }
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
  }
}

// Helper types for easier usage
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type InsertTables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert']
export type UpdateTables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update']

// Specific type aliases
export type AdAccount = Tables<'ad_accounts'>
export type Campaign = Tables<'campaigns'>
export type Adset = Tables<'adsets'>
export type Ad = Tables<'ads'>
export type Scope = Tables<'scopes'>
export type ScopeCampaign = Tables<'scope_campaigns'>
export type AdDailyMetrics = Tables<'ad_daily_metrics'>
export type ScopeDailyMetrics = Tables<'scope_daily_metrics'>
export type AdScorecard = Tables<'ad_scorecard'>
export type Alert = Tables<'alerts'>
