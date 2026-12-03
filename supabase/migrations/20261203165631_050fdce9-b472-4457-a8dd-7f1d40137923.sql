ALTER TABLE public.reports
  ADD COLUMN record_type text DEFAULT 'lab_report',
  ADD COLUMN title text,
  ADD COLUMN summary jsonb;

CREATE OR REPLACE FUNCTION public.validate_report_record_type()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.record_type IS NOT NULL AND NEW.record_type NOT IN ('lab_report','prescription','imaging','other') THEN
    RAISE EXCEPTION 'Invalid record_type: %', NEW.record_type;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.validate_report_record_type() FROM public, anon, authenticated;

CREATE TRIGGER reports_validate_record_type
BEFORE INSERT OR UPDATE OF record_type ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.validate_report_record_type();

ALTER TABLE public.results
  ADD COLUMN test_key text,
  ADD COLUMN trend jsonb;
CREATE INDEX results_test_key_idx ON public.results (test_key);

CREATE TABLE public.test_aliases (
  alias text PRIMARY KEY,
  test_key text,
  canonical_name text,
  canonical_unit text
);
GRANT SELECT ON public.test_aliases TO authenticated;
GRANT ALL ON public.test_aliases TO service_role;
ALTER TABLE public.test_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Logged-in users read test aliases" ON public.test_aliases
  FOR SELECT TO authenticated USING (true);