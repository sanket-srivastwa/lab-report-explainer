import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/**
 * Types for the family and doctor-sharing tables, which are added through Lovable
 * (docs prompt: lovable-prompt-family-doctors.md). Until Lovable regenerates types.ts,
 * `ext(client)` gives a client that knows these tables; afterwards it is a harmless cast.
 */
type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export type FamilyMembersRow = {
  id: string; user_id: string; name: string; relationship: string; health_profile: Json | null;
  report_names: string[]; created_at: string | null; updated_at: string | null;
};
export type SymptomChecksRow = {
  id: string; user_id: string; member_id: string | null; complaint: string; answers: Json; result: Json | null; created_at: string | null;
};
/** A doctor asking a patient to fill in a symptom check; answered checks are visible to that doctor only. */
export type SymptomRequestsRow = {
  id: string; share_id: string; doctor_user_id: string; patient_user_id: string; member_id: string | null;
  doctor_name: string; patient_name: string; message: string | null; status: "open" | "done" | "cancelled";
  symptom_check_id: string | null; created_at: string | null; completed_at: string | null;
};
export type UserRolesRow = { user_id: string; role: "patient" | "doctor" | "admin"; created_at: string | null };
export type DoctorProfilesRow = {
  user_id: string; full_name: string; registration_number: string; council: string; registration_year: number | null;
  specialty: string; clinic_name: string; city: string; phone: string | null;
  status: "pending" | "approved" | "rejected"; share_code: string | null; reviewed_at: string | null;
  rejection_reason: string | null; created_at: string | null;
};
export type DoctorSharesRow = {
  id: string; patient_user_id: string; member_id: string | null; doctor_user_id: string; patient_name: string;
  profile_snapshot: Json | null; report_ids: string[] | null; include_symptoms: boolean; expires_at: string | null;
  revoked_at: string | null; last_viewed_at: string | null; created_at: string | null;
};
export type ShareAccessLogRow = {
  id: string; share_id: string; doctor_user_id: string; action: string; report_id: string | null; created_at: string | null;
};

type NewTables = {
  family_members: Table<FamilyMembersRow, "user_id" | "name" | "relationship">;
  symptom_checks: Table<SymptomChecksRow, "user_id" | "complaint">;
  symptom_requests: Table<SymptomRequestsRow, "share_id" | "doctor_user_id" | "patient_user_id" | "doctor_name" | "patient_name">;
  user_roles: Table<UserRolesRow, "user_id" | "role">;
  doctor_profiles: Table<DoctorProfilesRow, "user_id" | "full_name" | "registration_number" | "council" | "specialty" | "clinic_name" | "city">;
  doctor_shares: Table<DoctorSharesRow, "patient_user_id" | "doctor_user_id" | "patient_name">;
  share_access_log: Table<ShareAccessLogRow, "share_id" | "doctor_user_id" | "action">;
};

export type ExtDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & { Tables: Database["public"]["Tables"] & NewTables };
};

export const ext = (client: SupabaseClient<Database>) => client as unknown as SupabaseClient<ExtDatabase>;
