import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ext } from "@/lib/db-ext";
import { toFamilyMember, type FamilyMember, type PersonId } from "@/lib/family";
import { displayName } from "@/lib/profile";
import { readProfile, type HealthProfile } from "@/lib/patient-profile";
import { readReportNames } from "@/lib/same-person";

type Client = SupabaseClient<Database>;

/** The account holder's family members (RLS limits rows to their own). */
export async function loadFamily(supabase: Client, userId: string): Promise<FamilyMember[]> {
  const { data, error } = await ext(supabase).from("family_members").select("*").eq("user_id", userId).order("created_at");
  if (error) {
    // Before the table exists (Lovable step not run yet) the app behaves as a single-person account.
    console.error("[family] could not load family members", error.message);
    return [];
  }
  return (data ?? []).map(toFamilyMember);
}

export type LoadedPerson = { id: PersonId; name: string | null; names: string[]; profile: HealthProfile | null };

/** One person on the account: the holder (id null, from auth metadata) or a family member. Null if it isn't theirs. */
export async function loadPerson(supabase: Client, userId: string, memberId: PersonId): Promise<LoadedPerson | null> {
  if (!memberId) {
    const { data } = await supabase.auth.getUser();
    const meta: Record<string, unknown> = data.user?.user_metadata ?? {};
    const name = displayName(meta) || null;
    return { id: null, name, names: [name, ...readReportNames(meta)].filter((n): n is string => !!n), profile: readProfile(meta) };
  }
  const { data, error } = await ext(supabase).from("family_members").select("*").eq("id", memberId).eq("user_id", userId).maybeSingle();
  if (error || !data) return null;
  const m = toFamilyMember(data);
  return { id: m.id, name: m.name, names: [m.name, ...m.report_names], profile: m.profile };
}

/** Remember a name printed on a family member's report so later uploads match them. */
export async function rememberMemberName(supabase: Client, userId: string, memberId: string, name: string, nameKey: (n: string) => string) {
  const person = await loadPerson(supabase, userId, memberId);
  if (!person) return;
  const known = person.names.slice(1);
  if (person.names.some(n => nameKey(n) === nameKey(name))) return;
  await ext(supabase).from("family_members").update({ report_names: [...known, name.trim()].slice(-10) }).eq("id", memberId).eq("user_id", userId);
}
