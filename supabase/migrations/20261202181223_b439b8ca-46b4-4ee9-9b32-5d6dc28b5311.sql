CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users NOT NULL,
  member_id uuid,
  file_path text,
  lab_name text,
  report_date date,
  status text DEFAULT 'uploaded',
  created_at timestamptz DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
CREATE INDEX reports_user_id_idx ON public.reports(user_id);
CREATE POLICY "Users select own reports" ON public.reports FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users insert own reports" ON public.reports FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users update own reports" ON public.reports FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users delete own reports" ON public.reports FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE TABLE public.results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid REFERENCES public.reports ON DELETE CASCADE,
  test_name text,
  value_raw text,
  value_numeric numeric,
  unit text,
  ref_low numeric,
  ref_high numeric,
  status text,
  confidence numeric,
  explanation jsonb
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.results TO authenticated;
GRANT ALL ON public.results TO service_role;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
CREATE INDEX results_report_id_idx ON public.results(report_id);
CREATE POLICY "Users select own results" ON public.results FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id AND r.user_id = (select auth.uid())));
CREATE POLICY "Users insert own results" ON public.results FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id AND r.user_id = (select auth.uid())));
CREATE POLICY "Users update own results" ON public.results FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id AND r.user_id = (select auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id AND r.user_id = (select auth.uid())));
CREATE POLICY "Users delete own results" ON public.results FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id AND r.user_id = (select auth.uid())));

CREATE TABLE public.critical_thresholds (
  test_name text PRIMARY KEY,
  low numeric,
  high numeric,
  source text
);
GRANT SELECT ON public.critical_thresholds TO authenticated;
GRANT ALL ON public.critical_thresholds TO service_role;
ALTER TABLE public.critical_thresholds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Logged-in users read thresholds" ON public.critical_thresholds FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users read own report files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'reports' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Users upload own report files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'reports' AND (storage.foldername(name))[1] = (select auth.uid())::text);