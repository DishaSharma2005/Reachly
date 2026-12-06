export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DataSourceEntityType = "startup" | "founder" | "founder_email";

export type DiscoveryJobStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type EmailDraftStatus = "draft" | "approved" | "archived" | "sent";

export type OutreachStatus =
  | "queued"
  | "sent"
  | "failed"
  | "replied"
  | "bounced"
  | "cancelled";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          education: Json;
          experience: Json;
          skills: string[];
          interests: string[];
          resume_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          education?: Json;
          experience?: Json;
          skills?: string[];
          interests?: string[];
          resume_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          education?: Json;
          experience?: Json;
          skills?: string[];
          interests?: string[];
          resume_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      startups: {
        Row: {
          id: string;
          name: string;
          website: string | null;
          description: string | null;
          industry: string | null;
          location: string | null;
          funding_stage: string | null;
          source_status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          website?: string | null;
          description?: string | null;
          industry?: string | null;
          location?: string | null;
          funding_stage?: string | null;
          source_status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          website?: string | null;
          description?: string | null;
          industry?: string | null;
          location?: string | null;
          funding_stage?: string | null;
          source_status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      founders: {
        Row: {
          id: string;
          full_name: string;
          designation: string | null;
          linkedin_url: string | null;
          startup_id: string;
          source_confidence: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          full_name: string;
          designation?: string | null;
          linkedin_url?: string | null;
          startup_id: string;
          source_confidence?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          designation?: string | null;
          linkedin_url?: string | null;
          startup_id?: string;
          source_confidence?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "founders_startup_id_fkey";
            columns: ["startup_id"];
            isOneToOne: false;
            referencedRelation: "startups";
            referencedColumns: ["id"];
          },
        ];
      };
      founder_emails: {
        Row: {
          id: string;
          founder_id: string;
          email: string;
          discovery_source: string | null;
          verification_status: string;
          verification_date: string | null;
          confidence: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          founder_id: string;
          email: string;
          discovery_source?: string | null;
          verification_status?: string;
          verification_date?: string | null;
          confidence?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          founder_id?: string;
          email?: string;
          discovery_source?: string | null;
          verification_status?: string;
          verification_date?: string | null;
          confidence?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "founder_emails_founder_id_fkey";
            columns: ["founder_id"];
            isOneToOne: false;
            referencedRelation: "founders";
            referencedColumns: ["id"];
          },
        ];
      };
      data_sources: {
        Row: {
          id: string;
          entity_type: DataSourceEntityType;
          entity_id: string;
          source_name: string;
          source_url: string | null;
          collected_at: string;
        };
        Insert: {
          id?: string;
          entity_type: DataSourceEntityType;
          entity_id: string;
          source_name: string;
          source_url?: string | null;
          collected_at?: string;
        };
        Update: {
          id?: string;
          entity_type?: DataSourceEntityType;
          entity_id?: string;
          source_name?: string;
          source_url?: string | null;
          collected_at?: string;
        };
        Relationships: [];
      };
      discovery_jobs: {
        Row: {
          id: string;
          user_id: string;
          job_type: string;
          status: DiscoveryJobStatus;
          filters: Json;
          records_found: number;
          error_message: string | null;
          created_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          job_type: string;
          status?: DiscoveryJobStatus;
          filters?: Json;
          records_found?: number;
          error_message?: string | null;
          created_at?: string;
          completed_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          job_type?: string;
          status?: DiscoveryJobStatus;
          filters?: Json;
          records_found?: number;
          error_message?: string | null;
          created_at?: string;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      matches: {
        Row: {
          id: string;
          user_id: string;
          founder_id: string;
          match_score: number;
          match_reasons: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          founder_id: string;
          match_score?: number;
          match_reasons?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          founder_id?: string;
          match_score?: number;
          match_reasons?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "matches_founder_id_fkey";
            columns: ["founder_id"];
            isOneToOne: false;
            referencedRelation: "founders";
            referencedColumns: ["id"];
          },
        ];
      };
      email_drafts: {
        Row: {
          id: string;
          user_id: string;
          founder_id: string;
          subject: string;
          body: string;
          status: EmailDraftStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          founder_id: string;
          subject?: string;
          body?: string;
          status?: EmailDraftStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          founder_id?: string;
          subject?: string;
          body?: string;
          status?: EmailDraftStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_drafts_founder_id_fkey";
            columns: ["founder_id"];
            isOneToOne: false;
            referencedRelation: "founders";
            referencedColumns: ["id"];
          },
        ];
      };
      outreach: {
        Row: {
          id: string;
          user_id: string;
          founder_id: string;
          email_draft_id: string;
          status: OutreachStatus;
          sent_at: string | null;
          follow_up_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          founder_id: string;
          email_draft_id: string;
          status?: OutreachStatus;
          sent_at?: string | null;
          follow_up_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          founder_id?: string;
          email_draft_id?: string;
          status?: OutreachStatus;
          sent_at?: string | null;
          follow_up_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "outreach_founder_id_fkey";
            columns: ["founder_id"];
            isOneToOne: false;
            referencedRelation: "founders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "outreach_email_draft_user_founder_fkey";
            columns: ["email_draft_id", "user_id", "founder_id"];
            isOneToOne: false;
            referencedRelation: "email_drafts";
            referencedColumns: ["id", "user_id", "founder_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      normalize_domain: {
        Args: {
          url: string;
        };
        Returns: string;
      };
      normalize_startup_text: {
        Args: {
          val: string | null;
        };
        Returns: string | null;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
