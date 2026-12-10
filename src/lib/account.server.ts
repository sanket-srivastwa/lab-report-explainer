import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Permanently deletes a user and everything they stored: report files in the private "reports" bucket,
 * report rows (results cascade), then the login itself. The login goes last, so a failure part-way can be retried.
 * Needs the service-role client: deleting a login isn't possible with the user's own session.
 */
export async function deleteAccountData(admin: SupabaseClient, userId: string): Promise<{ ok: true } | { ok: false; step: string }> {
  // 1. Files: everything in the user's folder, plus any file a report row points to.
  const paths = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from("reports").list(userId, { limit: 1000, offset });
    if (error) return { ok: false, step: "list files" };
    for (const f of data ?? []) if (f.name && f.id) paths.add(`${userId}/${f.name}`);
    if (!data || data.length < 1000) break;
  }
  const { data: rows, error: rowsError } = await admin.from("reports").select("file_path").eq("user_id", userId);
  if (rowsError) return { ok: false, step: "read reports" };
  for (const r of rows ?? []) if (typeof r.file_path === "string" && r.file_path.startsWith(`${userId}/`)) paths.add(r.file_path);
  const all = [...paths];
  for (let i = 0; i < all.length; i += 100) {
    const { error } = await admin.storage.from("reports").remove(all.slice(i, i + 100));
    if (error) return { ok: false, step: "delete files" };
  }
  // 2. Reports (results are removed with them).
  const { error: delError } = await admin.from("reports").delete().eq("user_id", userId);
  if (delError) return { ok: false, step: "delete reports" };
  // 3. The login, including the health profile kept in its metadata.
  const { error: userError } = await admin.auth.admin.deleteUser(userId);
  if (userError) return { ok: false, step: "delete login" };
  return { ok: true };
}
