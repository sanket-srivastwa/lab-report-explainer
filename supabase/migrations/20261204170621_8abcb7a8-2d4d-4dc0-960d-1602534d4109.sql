DROP POLICY IF EXISTS "Signed-in users read test aliases" ON public.test_aliases;
REVOKE ALL ON public.test_aliases FROM anon, authenticated;
GRANT ALL ON public.test_aliases TO service_role;