-- 1) family_members
CREATE TABLE public.family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  relationship text NOT NULL CHECK (relationship IN ('parent','spouse','child','sibling','grandparent','other')),
  health_profile jsonb,
  report_names text[] NOT NULL DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX family_members_user_id_idx ON public.family_members (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_members TO authenticated;
GRANT ALL ON public.family_members TO service_role;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users select own family members" ON public.family_members
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users insert own family members" ON public.family_members
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users update own family members" ON public.family_members
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users delete own family members" ON public.family_members
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.enforce_family_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- serialise inserts per account so two at once cannot both pass the count
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 0));
  IF (SELECT count(*) FROM public.family_members WHERE user_id = NEW.user_id) >= 5 THEN
    RAISE EXCEPTION 'family_limit';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_family_limit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER family_members_limit
  BEFORE INSERT ON public.family_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_family_limit();

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

CREATE TRIGGER family_members_set_updated_at
  BEFORE UPDATE ON public.family_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2) reports.member_id -> family_members
ALTER TABLE public.reports
  ADD CONSTRAINT reports_member_id_fkey FOREIGN KEY (member_id)
  REFERENCES public.family_members(id) ON DELETE CASCADE;
CREATE INDEX reports_user_member_idx ON public.reports (user_id, member_id);
CREATE INDEX reports_member_id_idx ON public.reports (member_id);

-- 3) symptom_checks
CREATE TABLE public.symptom_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid REFERENCES public.family_members(id) ON DELETE CASCADE,
  complaint text NOT NULL,
  answers jsonb NOT NULL DEFAULT '[]',
  result jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX symptom_checks_user_member_created_idx ON public.symptom_checks (user_id, member_id, created_at DESC);
CREATE INDEX symptom_checks_member_id_idx ON public.symptom_checks (member_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.symptom_checks TO authenticated;
GRANT ALL ON public.symptom_checks TO service_role;
ALTER TABLE public.symptom_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users select own symptom checks" ON public.symptom_checks
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users insert own symptom checks" ON public.symptom_checks
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users update own symptom checks" ON public.symptom_checks
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users delete own symptom checks" ON public.symptom_checks
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- 4) user_roles
CREATE TABLE public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('patient','doctor','admin')),
  created_at timestamptz DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own role" ON public.user_roles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

-- 5) doctor_profiles
CREATE TABLE public.doctor_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  registration_number text NOT NULL,
  council text NOT NULL,
  registration_year int,
  specialty text NOT NULL,
  clinic_name text NOT NULL,
  city text NOT NULL,
  phone text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  share_code text UNIQUE,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_profiles TO authenticated;
GRANT ALL ON public.doctor_profiles TO service_role;
ALTER TABLE public.doctor_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own doctor profile" ON public.doctor_profiles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

-- 6) doctor_shares
CREATE TABLE public.doctor_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid REFERENCES public.family_members(id) ON DELETE CASCADE,
  doctor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_name text NOT NULL,
  profile_snapshot jsonb,
  report_ids uuid[],
  include_symptoms boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX doctor_shares_patient_user_id_idx ON public.doctor_shares (patient_user_id);
CREATE INDEX doctor_shares_doctor_user_id_idx ON public.doctor_shares (doctor_user_id);
CREATE INDEX doctor_shares_member_id_idx ON public.doctor_shares (member_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_shares TO authenticated;
GRANT ALL ON public.doctor_shares TO service_role;
ALTER TABLE public.doctor_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Patient and doctor read share" ON public.doctor_shares
  FOR SELECT TO authenticated
  USING (patient_user_id = (SELECT auth.uid()) OR doctor_user_id = (SELECT auth.uid()));

-- 7) share_access_log
CREATE TABLE public.share_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.doctor_shares(id) ON DELETE CASCADE,
  doctor_user_id uuid NOT NULL,
  action text NOT NULL,
  report_id uuid,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX share_access_log_share_id_idx ON public.share_access_log (share_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.share_access_log TO authenticated;
GRANT ALL ON public.share_access_log TO service_role;
ALTER TABLE public.share_access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Patient and doctor read access log" ON public.share_access_log
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.doctor_shares s
    WHERE s.id = share_access_log.share_id
      AND (s.patient_user_id = (SELECT auth.uid()) OR s.doctor_user_id = (SELECT auth.uid()))
  ));

-- 8) doctor_can_see
CREATE OR REPLACE FUNCTION public.doctor_can_see(p_user_id uuid, p_member_id uuid, p_report_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.doctor_shares s
    WHERE s.doctor_user_id = auth.uid()
      AND s.patient_user_id = p_user_id
      AND s.member_id IS NOT DISTINCT FROM p_member_id
      AND s.revoked_at IS NULL
      AND (s.expires_at IS NULL OR s.expires_at > now())
      AND (s.report_ids IS NULL OR p_report_id = ANY (s.report_ids) OR p_report_id IS NULL)
  ) AND EXISTS (
    SELECT 1 FROM public.doctor_profiles d
    WHERE d.user_id = auth.uid() AND d.status = 'approved'
  )
$$;
REVOKE ALL ON FUNCTION public.doctor_can_see(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_can_see(uuid, uuid, uuid) TO authenticated, service_role;

-- 9) doctor read-only policies
CREATE POLICY "Doctors read shared reports" ON public.reports
  FOR SELECT TO authenticated
  USING (public.doctor_can_see(user_id, member_id, id));

CREATE POLICY "Doctors read shared results" ON public.results
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.reports r
    WHERE r.id = results.report_id AND public.doctor_can_see(r.user_id, r.member_id, r.id)
  ));

CREATE POLICY "Doctors read shared member" ON public.family_members
  FOR SELECT TO authenticated
  USING (public.doctor_can_see(user_id, id, NULL));

CREATE POLICY "Doctors read shared symptom checks" ON public.symptom_checks
  FOR SELECT TO authenticated
  USING (
    public.doctor_can_see(user_id, member_id, NULL)
    AND EXISTS (
      SELECT 1 FROM public.doctor_shares s
      WHERE s.doctor_user_id = (SELECT auth.uid())
        AND s.patient_user_id = symptom_checks.user_id
        AND s.member_id IS NOT DISTINCT FROM symptom_checks.member_id
        AND s.include_symptoms
        AND s.revoked_at IS NULL
        AND (s.expires_at IS NULL OR s.expires_at > now())
    )
  );