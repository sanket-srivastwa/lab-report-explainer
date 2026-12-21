import { supabase } from "@/integrations/supabase/client";
import { ext } from "@/lib/db-ext";
import type { Role } from "@/lib/doctor";

let cache: { userId: string; role: Role; at: number } | null = null;
const TTL_MS = 60_000;

/** The signed-in account's role for routing (RLS: users read only their own row). Server functions re-check it. */
export async function myRole(userId: string): Promise<Role> {
  if (cache && cache.userId === userId && Date.now() - cache.at < TTL_MS) return cache.role;
  const { data, error } = await ext(supabase).from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  const role: Role = error ? "patient" : data?.role ?? "patient";
  cache = { userId, role, at: Date.now() };
  return role;
}

export const forgetRole = () => { cache = null; };
