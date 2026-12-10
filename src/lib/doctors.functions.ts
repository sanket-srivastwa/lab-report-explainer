import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { findDoctorsSchema, type FindDoctorsResult } from "@/lib/doctors";

/** Signed-in users only, so the Google bill can't be run up by anyone on the internet. */
export const findDoctors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => findDoctorsSchema.parse(d))
  .handler(async ({ data }): Promise<FindDoctorsResult> => {
    const { searchDoctors } = await import("@/lib/doctors.server");
    return searchDoctors(data);
  });
