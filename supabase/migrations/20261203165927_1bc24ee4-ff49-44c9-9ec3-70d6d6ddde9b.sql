DROP POLICY "Logged-in users read test aliases" ON public.test_aliases;
CREATE POLICY "Signed-in users read test aliases" ON public.test_aliases
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);