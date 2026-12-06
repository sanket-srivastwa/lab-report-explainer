CREATE TABLE public.test_knowledge (
  test_key text PRIMARY KEY,
  what_it_measures text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.test_knowledge TO service_role;
ALTER TABLE public.test_knowledge ENABLE ROW LEVEL SECURITY;