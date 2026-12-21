CREATE TABLE public.symptom_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.doctor_shares(id) ON DELETE CASCADE,
  doctor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  doctor_name text NOT NULL,
  patient_name text NOT NULL,
  message text NULL CHECK (message IS NULL OR char_length(message) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  symptom_check_id uuid NULL REFERENCES public.symptom_checks(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  completed_at timestamptz NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.symptom_requests TO authenticated;
GRANT ALL ON public.symptom_requests TO service_role;

ALTER TABLE public.symptom_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Patient and doctor read symptom request" ON public.symptom_requests
  FOR SELECT TO authenticated
  USING (patient_user_id = (SELECT auth.uid()) OR doctor_user_id = (SELECT auth.uid()));

CREATE INDEX symptom_requests_patient_status_idx ON public.symptom_requests (patient_user_id, status);
CREATE INDEX symptom_requests_share_status_idx ON public.symptom_requests (share_id, status);
CREATE INDEX symptom_requests_symptom_check_id_idx ON public.symptom_requests (symptom_check_id);
CREATE INDEX symptom_requests_doctor_user_id_idx ON public.symptom_requests (doctor_user_id);
CREATE INDEX symptom_requests_member_id_idx ON public.symptom_requests (member_id);

CREATE OR REPLACE FUNCTION public.doctor_requested_check(p_check_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.symptom_requests r
    JOIN public.doctor_shares s ON s.id = r.share_id
    WHERE r.symptom_check_id = p_check_id
      AND r.doctor_user_id = auth.uid()
      AND r.status = 'done'
      AND s.revoked_at IS NULL
      AND (s.expires_at IS NULL OR s.expires_at > now())
  ) AND EXISTS (
    SELECT 1 FROM public.doctor_profiles d
    WHERE d.user_id = auth.uid() AND d.status = 'approved'
  )
$$;

REVOKE ALL ON FUNCTION public.doctor_requested_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_requested_check(uuid) TO authenticated, service_role;

CREATE POLICY "Doctors read requested symptom checks" ON public.symptom_checks
  FOR SELECT TO authenticated
  USING (public.doctor_requested_check(id));