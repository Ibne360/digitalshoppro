ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS shared_delivery boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shared_content text;