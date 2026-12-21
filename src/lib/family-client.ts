import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ext } from "@/lib/db-ext";
import { canAddMember, FAMILY_LIMIT_MESSAGE, familyMemberInputSchema, toFamilyMember, type FamilyMember, type FamilyMemberInput } from "@/lib/family";
import type { HealthProfile } from "@/lib/patient-profile";

const db = () => ext(supabase);

/** The account's family members. An error (e.g. the table isn't added yet) shows as "no family members". */
export const familyQuery = (userId: string) => queryOptions({
  queryKey: ["family", userId],
  queryFn: async (): Promise<FamilyMember[]> => {
    const { data, error } = await db().from("family_members").select("*").eq("user_id", userId).order("created_at");
    if (error) {
      console.error("[family] list failed", error.message);
      return [];
    }
    return (data ?? []).map(toFamilyMember);
  },
});

export async function addFamilyMember(userId: string, current: number, input: FamilyMemberInput, profile: HealthProfile | null): Promise<FamilyMember> {
  if (!canAddMember(current)) throw new Error(FAMILY_LIMIT_MESSAGE);
  const v = familyMemberInputSchema.parse(input);
  const { data, error } = await db().from("family_members")
    .insert({ user_id: userId, name: v.name, relationship: v.relationship, health_profile: profile as never })
    .select("*").single();
  if (error) throw new Error(/family_limit/.test(error.message) ? FAMILY_LIMIT_MESSAGE : "Could not add this person. Please try again.");
  return toFamilyMember(data);
}

export async function updateFamilyMember(id: string, input: FamilyMemberInput, profile: HealthProfile | null): Promise<void> {
  const v = familyMemberInputSchema.parse(input);
  const { error } = await db().from("family_members")
    .update({ name: v.name, relationship: v.relationship, health_profile: profile as never, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error("Could not save. Please try again.");
}

/** Removes a family member with all their reports (rows cascade) and their private files. */
export async function removeFamilyMember(id: string): Promise<void> {
  const { data: files } = await supabase.from("reports").select("file_path").eq("member_id", id);
  const { error } = await db().from("family_members").delete().eq("id", id);
  if (error) throw new Error("Could not remove this person. Please try again.");
  const paths = (files ?? []).map(f => f.file_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { error: fileError } = await supabase.storage.from("reports").remove(paths);
    if (fileError) console.error("[family] file removal failed", fileError.message);
  }
}
