ALTER TABLE public.ai_api_keys
  ADD COLUMN IF NOT EXISTS model_extract text,
  ADD COLUMN IF NOT EXISTS model_explain text,
  ADD COLUMN IF NOT EXISTS model_insights text;